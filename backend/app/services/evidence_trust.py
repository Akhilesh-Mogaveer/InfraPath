"""Module A-D: Evidence Trust Engine implementing T = 0.25G + 0.20I + 0.25A + 0.30C."""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

from app.config import EvidenceTrustConfig, get_settings
from app.utils.image_processing import ImageQualityMetrics, analyze_image_quality
from app.utils.validators import validate_coordinates


def compute_gps_reliability(
    *,
    latitude: float,
    longitude: float,
    gps_accuracy_m: float | None,
    distance_to_asset_m: float | None,
    match_radius_m: float = 50.0,
    config: EvidenceTrustConfig | None = None,
) -> tuple[float, dict[str, Any]]:
    """Compute G in [0, 1] from coordinate validity, GPS accuracy, and distance from matched asset."""
    cfg = config or get_settings().trust
    try:
        validate_coordinates(latitude, longitude)
        coords_valid = True
    except ValueError:
        coords_valid = False

    if not coords_valid:
        return 0.0, {"coords_valid": False, "reason": "Invalid or null-island coordinates"}

    # Accuracy score [0, 1]
    if gps_accuracy_m is None:
        acc_score = 0.35
        acc_note = "GPS accuracy missing (penalized to 0.35)"
    elif gps_accuracy_m <= cfg.ideal_gps_accuracy_m:
        acc_score = 1.0
        acc_note = f"High-precision GPS (±{gps_accuracy_m:.1f} m)"
    elif gps_accuracy_m >= cfg.max_gps_accuracy_m:
        acc_score = 0.05
        acc_note = f"Very coarse GPS (±{gps_accuracy_m:.1f} m)"
    else:
        acc_score = 1.0 - 0.95 * ((gps_accuracy_m - cfg.ideal_gps_accuracy_m) / (cfg.max_gps_accuracy_m - cfg.ideal_gps_accuracy_m))
        acc_note = f"Moderate GPS (±{gps_accuracy_m:.1f} m)"

    # Distance-to-matched-asset score [0, 1]
    if distance_to_asset_m is None:
        dist_score = 0.30
        dist_note = "No matched asset distance available"
    else:
        denom = max(1.0, match_radius_m)
        if distance_to_asset_m <= denom:
            dist_score = 1.0 - 0.35 * (distance_to_asset_m / denom)
            dist_note = f"Within matching radius ({distance_to_asset_m:.1f} m <= {denom:.0f} m)"
        else:
            over = min(1.0, (distance_to_asset_m - denom) / max(1.0, denom * 2.0))
            dist_score = max(0.0, 0.45 * (1.0 - over))
            dist_note = f"Outside matching radius ({distance_to_asset_m:.1f} m > {denom:.0f} m)"

    g = round(max(0.0, min(1.0, 0.60 * acc_score + 0.40 * dist_score)), 4)
    return g, {
        "coords_valid": True,
        "accuracy_m": gps_accuracy_m,
        "accuracy_score": round(acc_score, 4),
        "distance_to_asset_m": distance_to_asset_m,
        "distance_score": round(dist_score, 4),
        "note": f"{acc_note}; {dist_note}",
    }


def compute_image_quality(
    image_bytes: bytes | None,
    *,
    quality_metrics: ImageQualityMetrics | None = None,
    has_photo_on_file: bool = False,
    is_duplicate_photo: bool = False,
) -> tuple[float, dict[str, Any]]:
    """Compute I in [0, 1] from OpenCV resolution, blur, brightness, and readability."""
    if image_bytes is None and has_photo_on_file:
        base = 0.65
        if is_duplicate_photo:
            base = round(base * 0.25, 4)
        return base, {
            "has_photo": True,
            "seeded_or_archived": True,
            "duplicate_photo": is_duplicate_photo,
            "note": "Archived/seeded photo metadata on file" + (" (penalized for duplicate hash)" if is_duplicate_photo else ""),
        }

    metrics = quality_metrics or analyze_image_quality(image_bytes)
    if not metrics.valid:
        return 0.0, {
            "has_photo": image_bytes is not None,
            "valid": False,
            "issues": metrics.issues,
            "error": metrics.error,
            "note": metrics.error or "No valid photo provided",
        }

    score = metrics.quality_score
    if is_duplicate_photo:
        score = round(score * 0.25, 4)

    return score, {
        "has_photo": True,
        "valid": True,
        "width": metrics.width,
        "height": metrics.height,
        "blur_laplacian_var": metrics.blur_laplacian_var,
        "brightness_mean": metrics.brightness_mean,
        "contrast_std": metrics.contrast_std,
        "issues": metrics.issues,
        "duplicate_photo": is_duplicate_photo,
        "note": (
            f"{metrics.width}x{metrics.height} {metrics.format_name}, blur_var={metrics.blur_laplacian_var:.1f}"
            + (" [duplicate photo discounted]" if is_duplicate_photo else "")
        ),
    }


def compute_ai_confidence(
    *,
    classification_confidence: float | None,
    predicted_category: str | None = None,
    reported_category: str | None = None,
    is_fallback: bool = False,
    manually_verified: bool = False,
    severity_score: float | None = None,
) -> tuple[float, dict[str, Any]]:
    """Compute A in [0, 1] from actual AI classification confidence and verification status."""
    if manually_verified:
        return 0.9, {
            "raw_confidence": classification_confidence,
            "manually_verified": True,
            "is_fallback": is_fallback,
            "note": "Manually verified by field/review engineer",
        }

    if classification_confidence is None:
        return 0.0, {
            "raw_confidence": None,
            "is_fallback": True,
            "note": "AI classification missing",
        }

    conf = max(0.0, min(1.0, float(classification_confidence)))
    # Honest uncertainty handling: fallback heuristic cannot claim high AI confidence
    if is_fallback:
        conf = min(conf, 0.45)

    category_match = True
    if predicted_category and reported_category and predicted_category not in (
        "unverified_no_image",
        "unreadable_image",
        "no_defect_detected",
        "no_road_defect_detected",
        "unclassified_requires_manual_review",
    ):
        if predicted_category != reported_category:
            category_match = False
            conf *= 0.65

    if severity_score is not None and severity_score < 0.2:
        conf *= 0.7

    a = round(max(0.0, min(1.0, conf)), 4)
    return a, {
        "raw_confidence": round(float(classification_confidence), 4),
        "is_fallback": is_fallback,
        "category_match": category_match,
        "manually_verified": False,
        "note": (
            "Fallback quality assessment (requires manual verification)"
            if is_fallback
            else f"Model confidence {a:.2f} (category_match={category_match})"
        ),
    }


def compute_independent_corroboration(
    *,
    supporting_reports: list[dict[str, Any]],
    current_reporter_ref: str = "anon",
    current_phash: str | None = None,
    current_is_duplicate: bool = False,
    config: EvidenceTrustConfig | None = None,
) -> tuple[float, dict[str, Any]]:
    """Compute C in [0, 1] counting truly independent supporting reports.

    - Multiple reports from the same reporter are NOT counted as independent.
    - Duplicate photos (matching pHash or flagged duplicate) do NOT increase corroboration.
    """
    cfg = config or get_settings().trust
    if current_is_duplicate:
        return 0.0, {
            "independent_count": 0,
            "total_supporting": len(supporting_reports),
            "discounted_same_reporter": 0,
            "discounted_duplicate_photo": 1,
            "note": "Current report flagged as duplicate; adds 0 independent corroboration.",
        }

    seen_reporters: set[str] = set()
    if current_reporter_ref and current_reporter_ref != "anon":
        seen_reporters.add(current_reporter_ref)

    seen_hashes: set[str] = set()
    if current_phash:
        seen_hashes.add(current_phash)

    independent_count = 0
    same_reporter_skipped = 0
    dup_photo_skipped = 0

    for rep in supporting_reports:
        if rep.get("is_duplicate"):
            dup_photo_skipped += 1
            continue
        rep_hash = rep.get("phash")
        if rep_hash and rep_hash in seen_hashes:
            dup_photo_skipped += 1
            continue
        rep_ref = str(rep.get("reporter_ref") or rep.get("reporter") or "anon")
        if rep_ref != "anon" and rep_ref in seen_reporters:
            same_reporter_skipped += 1
            continue
        if rep_ref != "anon":
            seen_reporters.add(rep_ref)
        if rep_hash:
            seen_hashes.add(rep_hash)
        independent_count += 1

    # Diminishing returns saturation in [0, 1]: 0 -> 0.0, 1 -> ~0.28, 3 -> ~0.63, 6 -> ~0.86
    c = round(1.0 - math.exp(-independent_count / max(0.5, cfg.corroboration_saturation_k)), 4)
    return c, {
        "independent_count": independent_count,
        "total_supporting": len(supporting_reports),
        "discounted_same_reporter": same_reporter_skipped,
        "discounted_duplicate_photo": dup_photo_skipped,
        "note": f"{independent_count} independent supporting report(s) after deduplicating reporter/photo",
    }


@dataclass(frozen=True)
class EvidenceTrustResult:
    trust_score: float
    G_gps_reliability: float
    I_image_quality: float
    A_ai_confidence: float
    C_independent_corroboration: float
    weights: dict[str, float]
    missing_evidence: list[str]
    breakdown: dict[str, Any] = field(default_factory=dict)
    explanation: str = ""


def calculate_evidence_trust(
    *,
    latitude: float,
    longitude: float,
    gps_accuracy_m: float | None,
    distance_to_asset_m: float | None,
    match_radius_m: float = 50.0,
    image_bytes: bytes | None = None,
    quality_metrics: ImageQualityMetrics | None = None,
    has_photo_on_file: bool = False,
    is_duplicate_photo: bool = False,
    classification_confidence: float | None = None,
    predicted_category: str | None = None,
    reported_category: str | None = None,
    is_ai_fallback: bool = True,
    manually_verified: bool = False,
    severity_score: float | None = None,
    supporting_reports: list[dict[str, Any]] | None = None,
    current_reporter_ref: str = "anon",
    current_phash: str | None = None,
    current_is_duplicate: bool = False,
    config: EvidenceTrustConfig | None = None,
) -> EvidenceTrustResult:
    """Evaluate T = 0.25G + 0.20I + 0.25A + 0.30C with transparent missing-evidence reporting."""
    cfg = config or get_settings().trust
    g, g_info = compute_gps_reliability(
        latitude=latitude,
        longitude=longitude,
        gps_accuracy_m=gps_accuracy_m,
        distance_to_asset_m=distance_to_asset_m,
        match_radius_m=match_radius_m,
        config=cfg,
    )
    i_val, i_info = compute_image_quality(
        image_bytes,
        quality_metrics=quality_metrics,
        has_photo_on_file=has_photo_on_file,
        is_duplicate_photo=is_duplicate_photo,
    )
    a_val, a_info = compute_ai_confidence(
        classification_confidence=classification_confidence,
        predicted_category=predicted_category,
        reported_category=reported_category,
        is_fallback=is_ai_fallback,
        manually_verified=manually_verified,
        severity_score=severity_score,
    )
    c_val, c_info = compute_independent_corroboration(
        supporting_reports=supporting_reports or [],
        current_reporter_ref=current_reporter_ref,
        current_phash=current_phash,
        current_is_duplicate=current_is_duplicate,
        config=cfg,
    )

    total_w = cfg.w_gps + cfg.w_image + cfg.w_ai + cfg.w_corroboration
    w_g = cfg.w_gps / total_w
    w_i = cfg.w_image / total_w
    w_a = cfg.w_ai / total_w
    w_c = cfg.w_corroboration / total_w

    t = round(max(0.0, min(1.0, w_g * g + w_i * i_val + w_a * a_val + w_c * c_val)), 4)

    missing: list[str] = []
    if gps_accuracy_m is None:
        missing.append("gps_accuracy")
    if distance_to_asset_m is None:
        missing.append("matched_asset_distance")
    if image_bytes is None and not has_photo_on_file:
        missing.append("photograph")
    elif not i_info.get("valid", True):
        missing.append("valid_photograph")
    if is_ai_fallback and not manually_verified:
        missing.append("pretrained_ai_verification")
    if c_info["independent_count"] == 0:
        missing.append("independent_corroboration")

    explanation = (
        f"Trust T={t:.3f} from {w_g:.2f}*G({g:.2f}) + {w_i:.2f}*I({i_val:.2f}) "
        f"+ {w_a:.2f}*A({a_val:.2f}) + {w_c:.2f}*C({c_val:.2f})."
    )
    if missing:
        explanation += f" Missing/limited evidence: {', '.join(missing)}."

    return EvidenceTrustResult(
        trust_score=t,
        G_gps_reliability=g,
        I_image_quality=i_val,
        A_ai_confidence=a_val,
        C_independent_corroboration=c_val,
        weights={"G": round(w_g, 4), "I": round(w_i, 4), "A": round(w_a, 4), "C": round(w_c, 4)},
        missing_evidence=missing,
        breakdown={"gps": g_info, "image": i_info, "ai": a_info, "corroboration": c_info},
        explanation=explanation,
    )
