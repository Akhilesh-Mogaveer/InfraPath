"""Module A-C: Multi-signal duplicate report detection with explainable decisions."""
from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from app.config import DuplicateConfig, get_settings
from app.utils.geospatial import haversine_m
from app.utils.image_processing import embedding_cosine_similarity, phash_similarity
from app.utils.validators import normalize_issue_category

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def text_similarity(a: str | None, b: str | None) -> float:
    """Compute normalized token + character trigram cosine similarity in [0, 1]."""
    ta = (a or "").strip().lower()
    tb = (b or "").strip().lower()
    if not ta or not tb:
        return 0.0
    if ta == tb:
        return 1.0

    tokens_a = _TOKEN_RE.findall(ta)
    tokens_b = _TOKEN_RE.findall(tb)
    if not tokens_a or not tokens_b:
        return 0.0

    # Token cosine similarity
    ca, cb = Counter(tokens_a), Counter(tokens_b)
    vocab = set(ca) | set(cb)
    dot = sum(ca[w] * cb[w] for w in vocab)
    na = math.sqrt(sum(v * v for v in ca.values()))
    nb = math.sqrt(sum(v * v for v in cb.values()))
    tok_cos = dot / (na * nb) if na and nb else 0.0

    # Character 3-gram Jaccard
    def trigrams(s: str) -> set[str]:
        s_pad = f" {s} "
        return {s_pad[i : i + 3] for i in range(max(1, len(s_pad) - 2))}

    ga, gb = trigrams(ta), trigrams(tb)
    tri_jac = len(ga & gb) / max(1, len(ga | gb))
    return round(max(0.0, min(1.0, 0.65 * tok_cos + 0.35 * tri_jac)), 4)


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


@dataclass(frozen=True)
class DuplicateCandidateMatch:
    report_id: str
    is_duplicate: bool
    duplicate_type: str
    combined_similarity: float
    signals: dict[str, Any]
    explanation: str


@dataclass(frozen=True)
class DuplicateDetectionResult:
    is_duplicate: bool
    duplicate_type: str  # exact_photo_duplicate | near_duplicate | same_reporter_repeat | distinct
    matched_report_id: str | None
    similarity_score: float
    signals: dict[str, Any] = field(default_factory=dict)
    candidates: list[DuplicateCandidateMatch] = field(default_factory=list)
    explanation: str = ""


class DuplicateDetectorService:
    """Multi-signal duplicate detector that preserves distinct issues on the same asset."""

    def __init__(self, config: DuplicateConfig | None = None):
        self.config = config or get_settings().duplicates

    def evaluate(
        self,
        *,
        asset_id: str | None,
        issue_category: str,
        latitude: float,
        longitude: float,
        submitted_at: datetime,
        reporter_ref: str = "anon",
        phash: str | None = None,
        image_embedding: list[float] | None = None,
        description: str = "",
        existing_reports: list[dict[str, Any]] | None = None,
    ) -> DuplicateDetectionResult:
        cat = normalize_issue_category(issue_category)
        sub_ts = _aware(submitted_at)
        existing = existing_reports or []

        matches: list[DuplicateCandidateMatch] = []
        for ex in existing:
            ex_cat = normalize_issue_category(ex.get("issue_category") or ex.get("category") or cat)
            # Different issue categories on the same asset must NOT be combined as duplicates.
            if ex_cat != cat:
                continue

            ex_asset_id = ex.get("asset_id")
            same_asset = bool(asset_id and ex_asset_id and asset_id == ex_asset_id)

            ex_lat = ex.get("latitude") if ex.get("latitude") is not None else ex.get("lat")
            ex_lon = ex.get("longitude") if ex.get("longitude") is not None else ex.get("lon")
            geo_dist_m = (
                round(haversine_m(latitude, longitude, float(ex_lat), float(ex_lon)), 2)
                if ex_lat is not None and ex_lon is not None
                else None
            )

            # Must share asset or be within geographic proximity
            if not same_asset and (geo_dist_m is None or geo_dist_m > self.config.geo_proximity_m):
                continue

            ex_ts_raw = ex.get("submitted_at") or ex.get("created_at")
            if isinstance(ex_ts_raw, str):
                ex_ts = _aware(datetime.fromisoformat(ex_ts_raw.replace("Z", "+00:00")))
            elif isinstance(ex_ts_raw, datetime):
                ex_ts = _aware(ex_ts_raw)
            else:
                ex_ts = sub_ts

            time_diff_hours = abs((sub_ts - ex_ts).total_seconds()) / 3600.0
            if time_diff_hours > self.config.case_window_hours:
                continue

            ex_phash = ex.get("phash")
            raw_phash_sim, phash_hamming = phash_similarity(phash, ex_phash)
            # Only Hamming distances < 16 indicate real perceptual overlap (32 is random chance).
            phash_sim = round(max(0.0, 1.0 - phash_hamming / 16.0), 4) if phash_hamming is not None else 0.0
            emb_sim = embedding_cosine_similarity(image_embedding, ex.get("image_embedding") or ex.get("image_embedding_json"))
            img_sim = round(max(phash_sim, emb_sim), 4)

            txt_sim = text_similarity(description, ex.get("description") or ex.get("note") or "")
            ex_reporter = str(ex.get("reporter_ref") or ex.get("reporter") or "anon")
            same_reporter = bool(reporter_ref and reporter_ref != "anon" and ex_reporter == reporter_ref)

            prox_score = 1.0 if same_asset else max(0.0, 1.0 - (geo_dist_m or 0.0) / max(1.0, self.config.geo_proximity_m))
            time_score = max(0.0, 1.0 - (time_diff_hours / max(1.0, self.config.duplicate_window_hours)))

            # Weighted multi-signal similarity
            has_image = bool(phash or image_embedding) and bool(ex_phash or ex.get("image_embedding") or ex.get("image_embedding_json"))
            has_text = bool((description or "").strip()) and bool((ex.get("description") or ex.get("note") or "").strip())

            weights_sum = 0.25 + 0.15  # geo/asset + time
            score = 0.25 * prox_score + 0.15 * time_score
            if has_image:
                score += 0.40 * img_sim
                weights_sum += 0.40
            if has_text:
                score += 0.20 * txt_sim
                weights_sum += 0.20
            combined = round(score / weights_sum, 4)

            is_photo_dup = (
                (phash_hamming is not None and phash_hamming <= self.config.phash_max_hamming)
                or emb_sim >= self.config.image_sim_threshold
            )
            is_text_dup = has_text and txt_sim >= self.config.text_sim_threshold and time_diff_hours <= self.config.duplicate_window_hours
            is_reporter_repeat = same_reporter and time_diff_hours <= self.config.duplicate_window_hours

            is_dup = bool(
                is_photo_dup
                or is_reporter_repeat
                or (is_text_dup and (same_asset or (geo_dist_m is not None and geo_dist_m <= self.config.geo_proximity_m)))
                or (
                    combined >= self.config.combined_threshold
                    and (img_sim >= 0.78 or txt_sim >= 0.50)
                    and time_diff_hours <= self.config.duplicate_window_hours
                )
            )

            if is_photo_dup:
                dup_type = "exact_photo_duplicate"
                reason = (
                    f"Matches report {ex['id']} via perceptual image similarity "
                    f"(pHash distance={phash_hamming}, image_sim={img_sim:.2f})."
                )
            elif is_reporter_repeat:
                dup_type = "same_reporter_repeat"
                reason = (
                    f"Submitted by same reporter '{reporter_ref}' on the same asset/issue within "
                    f"{time_diff_hours:.1f} h of {ex['id']}."
                )
            elif is_dup:
                dup_type = "near_duplicate"
                reason = (
                    f"Near-duplicate of {ex['id']} (combined similarity={combined:.2f}, "
                    f"text_sim={txt_sim:.2f}, geo_dist={geo_dist_m} m, dt={time_diff_hours:.1f} h)."
                )
            else:
                dup_type = "distinct"
                reason = (
                    f"Distinct corroborating report on {ex.get('asset_id') or 'nearby location'} "
                    f"(different reporter and distinct evidence vs {ex['id']})."
                )

            signals = {
                "same_asset": same_asset,
                "same_category": True,
                "same_reporter": same_reporter,
                "geo_distance_m": geo_dist_m,
                "time_diff_hours": round(time_diff_hours, 2),
                "phash_hamming": phash_hamming,
                "phash_similarity": phash_sim,
                "embedding_similarity": round(emb_sim, 4),
                "image_similarity": img_sim,
                "text_similarity": txt_sim,
                "combined_similarity": combined,
            }
            matches.append(
                DuplicateCandidateMatch(
                    report_id=str(ex["id"]),
                    is_duplicate=is_dup,
                    duplicate_type=dup_type,
                    combined_similarity=combined,
                    signals=signals,
                    explanation=reason,
                )
            )

        matches.sort(key=lambda m: (not m.is_duplicate, -m.combined_similarity))
        if not matches:
            return DuplicateDetectionResult(
                is_duplicate=False,
                duplicate_type="distinct",
                matched_report_id=None,
                similarity_score=0.0,
                signals={"checked_reports": len(existing)},
                candidates=[],
                explanation="No prior reports found for the same asset/proximity and issue category within the time window.",
            )

        top = matches[0]
        return DuplicateDetectionResult(
            is_duplicate=top.is_duplicate,
            duplicate_type=top.duplicate_type,
            matched_report_id=top.report_id if top.is_duplicate else None,
            similarity_score=top.combined_similarity,
            signals=top.signals,
            candidates=matches[:5],
            explanation=top.explanation,
        )
