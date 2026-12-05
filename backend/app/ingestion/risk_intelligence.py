"""Explainable municipal infrastructure risk intelligence (city-isolated, zero fabricated data).

Modules:
1. Recurring complaint detection (separating duplicate submissions from repeated complaints).
2. Infrastructure hotspot detection (verified coordinates or ward-level fallback; never fabricated).
3. Explainable PoF x CoF risk scoring (separating measured inputs from transparent assumptions).
4. Priority maintenance recommendations with evidence gaps & verification flags.
5. Official review & override persistence with preserved score provenance.
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from .normalizer import deduplicate_records
from .sources import DEFAULT_PROCESSED_DIR, SOURCES_CSV, city_slug, list_merged_sources, utc_now_iso
from .validators import scrub_inline_pii

VALID_REVIEW_DECISIONS = (
    "pending_municipal_verification",
    "approved",
    "deferred",
    "rejected",
)
VALID_RISK_TIERS = ("Critical", "High", "Moderate", "Low")

# Explicit, inspectable domain taxonomy assumptions (never presented as measured asset data).
CATEGORY_CRITICALITY: dict[str, tuple[float, bool, str]] = {
    "storm  water drain(swd)": (0.90, True, "Flood conveyance / stormwater drainage failure"),
    "storm water drain(swd)": (0.90, True, "Flood conveyance / stormwater drainage failure"),
    "lakes": (0.86, True, "Waterbody / bund & stormwater retention risk"),
    "water crisis": (0.84, True, "Essential potable water supply interruption"),
    "road maintenance(engg)": (0.78, True, "Carriageway, pothole & roadside drain safety"),
    "road infrastructure": (0.78, True, "Core roadway structural condition"),
    "major roads": (0.82, True, "Arterial corridor mobility & safety"),
    "traffic engineer cell (tec)": (0.74, True, "Traffic signal & junction safety"),
    "electrical": (0.64, True, "Public streetlighting & electrical hazard"),
    "forest": (0.60, True, "Fallen/obstructing trees on corridors"),
    "solid waste (garbage) related": (0.50, True, "Sanitation backlog & drain-choking waste"),
    "sanitation": (0.48, True, "Public sanitation & hygiene hazard"),
    "optical fiber cables (ofc)": (0.46, True, "Utility trenching / exposed cable hazard"),
    "parks and play grounds": (0.40, True, "Public park infrastructure"),
    "roads": (0.78, True, "Roadway condition & safety"),
    "drains": (0.88, True, "Stormwater drain blockage or collapse"),
    "water": (0.84, True, "Potable water distribution fault"),
    "waste": (0.50, True, "Solid waste accumulation"),
    # Non-infrastructure / administrative categories deliberately kept low
    "e khata / khata services": (0.15, False, "Administrative property documentation"),
    "revenue department": (0.15, False, "Revenue / administrative service"),
    "property tax services": (0.15, False, "Tax administration"),
    "veterinary": (0.20, False, "Animal / veterinary services (non-structural)"),
    "health dept": (0.25, False, "Public health service (non-structural)"),
    "advertisement": (0.18, False, "Signage / advertisement regulation"),
    "bbmp election branch": (0.10, False, "Electoral administrative service"),
    "education": (0.20, False, "Education administration"),
    "welfare schemes": (0.15, False, "Social welfare administration"),
    "call center": (0.15, False, "Support routing"),
    "information technology": (0.20, False, "IT support"),
    "indira canteen": (0.22, False, "Food service operations"),
    "markets": (0.35, True, "Municipal market facility maintenance"),
    "estate": (0.25, False, "Municipal estate administration"),
    "others": (0.25, False, "Unclassified grievance category"),
}

_SEVERE_KEYWORDS = (
    "collapse",
    "flood",
    "submerg",
    "stagnation",
    "overflow",
    "fallen",
    "dead/fallen",
    "pothole",
    "road cutting",
    "road side drains",
    "open drain",
    "shock",
    "spark",
    "broken",
    "damage",
    "block",
)
_ENVIRONMENTAL_KEYWORDS = (
    "drain",
    "swd",
    "storm",
    "water",
    "lake",
    "flood",
    "stagnation",
    "tree",
    "fallen",
    "garbage dump",
)
_OPEN_STATUSES = {"open", "registered", "in progress", "pending", "reopen", "long term solution"}


def _norm(val: Any) -> str:
    return " ".join(str(val or "").strip().lower().split())


def _safe_slug(val: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9]+", "-", (val or "").strip()).strip("-").upper()
    return cleaned or "UNKNOWN"


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)


def _risk_tier(score: float) -> str:
    if score >= 16.0:
        return "Critical"
    if score >= 11.0:
        return "High"
    if score >= 6.5:
        return "Moderate"
    return "Low"


def _valid_coord(lat: Any, lon: Any) -> tuple[float, float] | None:
    if lat is None or lon is None:
        return None
    try:
        la = float(lat)
        lo = float(lon)
    except (TypeError, ValueError):
        return None
    if not (-90.0 <= la <= 90.0 and -180.0 <= lo <= 180.0):
        return None
    if la == 0.0 and lo == 0.0:
        return None
    return la, lo


def _find_authoritative_boundaries(city: str, processed_dir: Path) -> list[str]:
    """Return authoritative municipal ward boundary files ONLY if present for this city."""
    cdir = processed_dir / city_slug(city)
    if not cdir.exists():
        return []
    found: list[str] = []
    for p in cdir.glob("*.geojson"):
        found.append(p.name)
    return sorted(found)


def _criticality_for(category: str) -> tuple[float, bool, str]:
    key = _norm(category)
    if key in CATEGORY_CRITICALITY:
        return CATEGORY_CRITICALITY[key]
    if any(k in key for k in ("drain", "flood", "swd", "sewer")):
        return (0.85, True, "Drainage/stormwater keyword fallback assumption")
    if any(k in key for k in ("road", "bridge", "pothole", "traffic")):
        return (0.75, True, "Transport infrastructure keyword fallback assumption")
    if any(k in key for k in ("water", "pipe", "supply")):
        return (0.80, True, "Water supply keyword fallback assumption")
    if any(k in key for k in ("electric", "light", "power")):
        return (0.62, True, "Electrical/lighting keyword fallback assumption")
    return (0.25, False, "Unmapped category conservative baseline assumption")


def _environmental_exposure_for(
    category: str,
    records: list[dict[str, Any]],
) -> tuple[float, bool, str]:
    """Return (score 0.25..1.0, has_environmental_signal, explanation)."""
    text_blob = " ".join(
        _norm(f"{category} {r.get('subcategory', '')} {r.get('description', '')}")
        for r in records[:25]
    )
    hits = [kw for kw in _ENVIRONMENTAL_KEYWORDS if kw in text_blob]
    if hits:
        score = min(0.95, 0.35 + 0.15 * min(4, len(hits)))
        return (
            round(score, 3),
            True,
            f"Category/complaint evidence indicates weather/corridor sensitivity ({', '.join(hits[:3])}); no local flood-zone polygon overlay attached.",
        )
    return (
        0.25,
        False,
        "No flood-zone GeoJSON or environmental exposure keywords observed; conservative baseline 0.25 applied.",
    )


def _severity_evidence_for(records: list[dict[str, Any]]) -> tuple[float, dict[str, Any]]:
    """Measure observed severity strictly from status & complaint text without fabricating repair state."""
    total = len(records)
    if total == 0:
        return 0.0, {"open_or_reopened": 0, "reopened": 0, "keyword_hits": 0, "observed_signals": 0}

    open_or_reopened = 0
    reopened = 0
    keyword_hits = 0
    missing_status = 0
    missing_details = 0

    for r in records:
        st = _norm(r.get("status"))
        if not st or st in ("unknown", "[empty]"):
            missing_status += 1
        elif st in _OPEN_STATUSES:
            open_or_reopened += 1
            if st == "reopen":
                reopened += 1

        text = _norm(f"{r.get('subcategory', '')} {r.get('description', '')}")
        if not text:
            missing_details += 1
        elif any(kw in text for kw in _SEVERE_KEYWORDS):
            keyword_hits += 1

    known_status_count = max(1, total - missing_status)
    open_ratio = open_or_reopened / known_status_count if (total - missing_status) > 0 else 0.0
    reopen_ratio = reopened / known_status_count if (total - missing_status) > 0 else 0.0
    kw_ratio = keyword_hits / total

    # Conservative weighted evidence: zero open & zero severity keywords -> 0.0 (never inflated)
    raw = min(1.0, 0.45 * open_ratio + 0.25 * min(1.0, reopen_ratio * 2.5) + 0.30 * kw_ratio)
    return round(raw, 4), {
        "open_or_reopened": open_or_reopened,
        "reopened": reopened,
        "keyword_hits": keyword_hits,
        "missing_status_count": missing_status,
        "missing_detail_count": missing_details,
    }


def _factor_contributions_pct(parts: dict[str, float], weights: dict[str, float]) -> dict[str, float]:
    weighted = {k: max(0.0, parts[k] * weights[k]) for k in weights}
    total = sum(weighted.values())
    if total <= 0:
        equal = round(100.0 / len(weights), 1)
        return {k: equal for k in weights}
    raw_pct = {k: (weighted[k] / total) * 100.0 for k in weights}
    rounded = {k: round(v, 1) for k, v in raw_pct.items()}
    diff = round(100.0 - sum(rounded.values()), 1)
    top_key = max(rounded, key=lambda k: rounded[k])
    rounded[top_key] = round(rounded[top_key] + diff, 1)
    return rounded


def detect_recurring_complaints(
    raw_records: list[dict[str, Any]],
) -> dict[str, Any]:
    """Separate duplicate submissions from genuine recurring infrastructure problems across ward/category/time."""
    if not raw_records:
        return {
            "raw_input_records": 0,
            "deduplicated_records": 0,
            "duplicate_submissions_collapsed": 0,
            "ambiguous_records": 0,
            "recurring_clusters": [],
            "clean_records": [],
        }

    clean_records, duplicates_collapsed = deduplicate_records(raw_records, [])
    ambiguous_count = sum(1 for r in clean_records if r.get("ambiguous_match"))

    grouped: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for rec in clean_records:
        ward = (rec.get("ward") or "Unknown ward").strip()
        cat = (rec.get("category") or "Uncategorized").strip()
        grouped[(_norm(ward), _norm(cat))].append(rec)

    clusters: list[dict[str, Any]] = []
    for (_, _), recs in grouped.items():
        ward_label = (recs[0].get("ward") or "Unknown ward").strip()
        cat_label = (recs[0].get("category") or "Uncategorized").strip()
        dates = sorted({str(r["grievance_date"]) for r in recs if r.get("grievance_date")})
        months = sorted({d[:7] for d in dates if len(d) >= 7})
        sub_counts = Counter((r.get("subcategory") or "Unspecified").strip() for r in recs)
        top_sub, top_sub_cnt = sub_counts.most_common(1)[0]
        statuses = Counter((r.get("status") or "Unknown").strip() for r in recs)
        source_ids = sorted({sid for r in recs for sid in (r.get("source_ids") or [r.get("source_id")]) if sid})
        sample_ids = [r.get("complaint_id") or r.get("record_uid") for r in recs[:10]]
        distinct_cids = {str(r.get("complaint_id")).strip() for r in recs if r.get("complaint_id")}

        clusters.append(
            {
                "cluster_id": f"{city_slug(recs[0].get('city', 'city'))}-{_safe_slug(ward_label)}-{_safe_slug(cat_label)}",
                "ward": ward_label,
                "category": cat_label,
                "top_subcategory": top_sub if top_sub != "Unspecified" else None,
                "top_subcategory_count": top_sub_cnt if top_sub != "Unspecified" else 0,
                "distinct_complaints": len(recs),
                "unique_complaint_ids_count": len(distinct_cids),
                "is_recurring": len(recs) >= 2,
                "active_dates": len(dates),
                "active_months": len(months),
                "earliest_date": dates[0] if dates else None,
                "latest_date": dates[-1] if dates else None,
                "status_breakdown": dict(statuses),
                "source_ids": source_ids,
                "sample_complaint_ids": sample_ids,
                "ambiguous_match_count": sum(1 for r in recs if r.get("ambiguous_match")),
                "records": recs,
            }
        )

    clusters.sort(key=lambda c: (-int(c["is_recurring"]), -c["distinct_complaints"], -c["active_dates"], c["ward"]))
    return {
        "raw_input_records": len(raw_records),
        "deduplicated_records": len(clean_records),
        "duplicate_submissions_collapsed": duplicates_collapsed,
        "ambiguous_records": ambiguous_count,
        "recurring_clusters": clusters,
        "clean_records": clean_records,
    }


def detect_hotspots(
    clean_records: list[dict[str, Any]],
    *,
    city: str,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
) -> dict[str, Any]:
    """Detect spatial hotspots using verified coordinates or authoritative boundaries, falling back to ward level."""
    boundary_files = _find_authoritative_boundaries(city, processed_dir)
    geo_records: list[tuple[float, float, dict[str, Any]]] = []
    for r in clean_records:
        pt = _valid_coord(r.get("latitude"), r.get("longitude"))
        if pt is not None:
            geo_records.append((pt[0], pt[1], r))

    if geo_records:
        # Spatial ~250m coordinate cell aggregation strictly from verified coordinates
        cells: dict[tuple[float, float], list[dict[str, Any]]] = defaultdict(list)
        for la, lo, rec in geo_records:
            cells[(round(la, 3), round(lo, 3))].append(rec)

        hotspots = []
        for (clat, clon), recs in cells.items():
            cats = Counter((r.get("category") or "Uncategorized").strip() for r in recs)
            wards = Counter((r.get("ward") or "Unknown ward").strip() for r in recs)
            hotspots.append(
                {
                    "hotspot_id": f"GEO-{clat:.3f}-{clon:.3f}",
                    "spatial_mode": "coordinate_cluster",
                    "ward": wards.most_common(1)[0][0],
                    "dominant_category": cats.most_common(1)[0][0],
                    "distinct_complaints": len(recs),
                    "category_count": len(cats),
                    "latitude": round(sum(float(r["latitude"]) for r in recs) / len(recs), 6),
                    "longitude": round(sum(float(r["longitude"]) for r in recs) / len(recs), 6),
                    "geolocated": True,
                    "source_ids": sorted({sid for r in recs for sid in (r.get("source_ids") or [r.get("source_id")]) if sid}),
                }
            )
        hotspots.sort(key=lambda h: (-h["distinct_complaints"], h["ward"]))
        return {
            "spatial_mode": "coordinate_cluster",
            "geolocated_records": len(geo_records),
            "total_records": len(clean_records),
            "authoritative_boundaries": boundary_files,
            "coordinates_fabricated": False,
            "limitation_note": None,
            "hotspots": hotspots,
        }

    # Ward-level fallback when coordinates and polygons are absent (never fabricate coordinates)
    by_ward: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in clean_records:
        by_ward[(r.get("ward") or "Unknown ward").strip()].append(r)

    hotspots = []
    for ward_name, recs in by_ward.items():
        cats = Counter((r.get("category") or "Uncategorized").strip() for r in recs)
        dates = sorted({str(r["grievance_date"]) for r in recs if r.get("grievance_date")})
        hotspots.append(
            {
                "hotspot_id": f"WARD-{_safe_slug(ward_name)}",
                "spatial_mode": "ward_level_fallback",
                "ward": ward_name,
                "dominant_category": cats.most_common(1)[0][0],
                "distinct_complaints": len(recs),
                "category_count": len(cats),
                "active_dates": len(dates),
                "latitude": None,
                "longitude": None,
                "geolocated": False,
                "source_ids": sorted({sid for r in recs for sid in (r.get("source_ids") or [r.get("source_id")]) if sid}),
            }
        )
    hotspots.sort(key=lambda h: (-h["distinct_complaints"], h["ward"]))
    return {
        "spatial_mode": "ward_level_fallback",
        "geolocated_records": 0,
        "total_records": len(clean_records),
        "authoritative_boundaries": boundary_files,
        "coordinates_fabricated": False,
        "limitation_note": (
            f"No verified GPS coordinates or authoritative ward boundary GeoJSON exist for {city}. "
            "Hotspots are aggregated strictly at Ward Name level without fabricating coordinates."
        ),
        "hotspots": hotspots,
    }


def load_risk_reviews(city: str = "Bengaluru", *, processed_dir: Path = DEFAULT_PROCESSED_DIR) -> dict[str, Any]:
    path = processed_dir / city_slug(city) / "risk_reviews.json"
    doc = _read_json(path, default={"city": city, "reviews": {}})
    if not isinstance(doc, dict) or not isinstance(doc.get("reviews"), dict):
        return {"city": city, "reviews": {}}
    return doc


def save_risk_review(
    recommendation_id: str,
    *,
    city: str = "Bengaluru",
    decision: str,
    reason: str,
    reviewer_role: str = "Municipal Official",
    adjusted_tier: str | None = None,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
) -> dict[str, Any]:
    """Record an official's review/override for a recommendation while preserving original risk scores."""
    dec = (decision or "").strip().lower()
    if dec not in VALID_REVIEW_DECISIONS:
        raise ValueError(f"Invalid review decision '{decision}'. Allowed: {', '.join(VALID_REVIEW_DECISIONS)}")
    clean_reason = scrub_inline_pii((reason or "").strip())
    if len(clean_reason) < 5:
        raise ValueError("Review reason must be at least 5 characters.")
    clean_role = scrub_inline_pii((reviewer_role or "Municipal Official").strip()) or "Municipal Official"
    if adjusted_tier is not None and adjusted_tier not in VALID_RISK_TIERS:
        raise ValueError(f"Invalid adjusted_tier '{adjusted_tier}'. Allowed: {', '.join(VALID_RISK_TIERS)}")

    path = processed_dir / city_slug(city) / "risk_reviews.json"
    doc = load_risk_reviews(city, processed_dir=processed_dir)
    prev = doc["reviews"].get(recommendation_id)
    history = list(prev.get("history") or []) if isinstance(prev, dict) else []
    entry = {
        "decision": dec,
        "adjusted_tier": adjusted_tier,
        "reason": clean_reason,
        "reviewer_role": clean_role,
        "reviewed_at": utc_now_iso(),
    }
    history.append(entry)
    doc["reviews"][recommendation_id] = {
        **entry,
        "recommendation_id": recommendation_id,
        "history": history[-10:],
    }
    doc["updated_at"] = entry["reviewed_at"]
    _write_json(path, doc)
    return doc["reviews"][recommendation_id]


def _score_cluster(
    cluster: dict[str, Any],
    *,
    max_cluster_count: int,
    has_geo: bool,
    has_boundaries: bool,
    archive_ward_count: int | None,
    archive_cat_count: int | None,
) -> dict[str, Any]:
    recs: list[dict[str, Any]] = cluster["records"]
    distinct_cnt = cluster["distinct_complaints"]
    active_days = max(1, cluster["active_dates"])

    # 1. Recurrence factor (measured: volume damped logarithmically + multi-day persistence + repeat signal)
    scale_denom = max(5, max_cluster_count)
    density = min(1.0, math.log1p(distinct_cnt) / math.log1p(scale_denom))
    persistence = min(1.0, (active_days - 1) / 14.0) if active_days > 1 else 0.15
    recurrence_val = round(min(1.0, 0.65 * density + 0.35 * persistence), 4)

    # 2. Severity evidence (measured: open/reopen statuses & observed hazard keywords)
    severity_val, sev_meta = _severity_evidence_for(recs)

    # 3. Infrastructure criticality (explicit domain taxonomy assumption)
    crit_val, is_infra, crit_note = _criticality_for(cluster["category"])

    # 4. Environmental exposure (explicitly labeled context vs neutral floor)
    env_val, env_measured, env_note = _environmental_exposure_for(cluster["category"], recs)

    pof = round(1.0 + 4.0 * (0.55 * recurrence_val + 0.45 * severity_val), 2)
    cof = round(1.0 + 4.0 * (0.65 * crit_val + 0.35 * env_val), 2)
    risk_score = round(pof * cof, 2)
    risk_tier = _risk_tier(risk_score)

    parts = {
        "recurrence": recurrence_val,
        "severity_evidence": severity_val,
        "infrastructure_criticality": crit_val,
        "environmental_exposure": env_val,
    }
    # Effective overall linear factor weights reflecting PoF (55/45) + CoF (65/35) blend
    weights = {
        "recurrence": 0.275,
        "severity_evidence": 0.225,
        "infrastructure_criticality": 0.325,
        "environmental_exposure": 0.175,
    }
    contributions_pct = _factor_contributions_pct(parts, weights)

    missing_evidence: list[str] = []
    confidence_score = 1.0
    if not has_geo:
        missing_evidence.append("No GPS coordinates (lat/lon) in source records")
        confidence_score -= 0.25
    if not has_boundaries:
        missing_evidence.append("No authoritative ward boundary GeoJSON loaded")
        confidence_score -= 0.15
    if not env_measured:
        missing_evidence.append("No local flood-zone or environmental sensor overlay")
        confidence_score -= 0.15
    if distinct_cnt < 3:
        missing_evidence.append(f"Low sample evidence ({distinct_cnt} normalized record(s) in cluster)")
        confidence_score -= 0.15
    if sev_meta["missing_detail_count"] == distinct_cnt:
        missing_evidence.append("Complaint narrative/description absent in source export")
        confidence_score -= 0.10
    if sev_meta["missing_status_count"] > 0:
        missing_evidence.append(f"{sev_meta['missing_status_count']} record(s) missing status")
        confidence_score -= 0.05
    missing_evidence.append("Physical asset inventory, repair logs & closure timestamps unavailable")

    confidence_score = round(max(0.15, min(0.95, confidence_score)), 2)
    confidence_level = "High" if confidence_score >= 0.7 else ("Moderate" if confidence_score >= 0.45 else "Low")

    measured_inputs = {
        "distinct_complaints": distinct_cnt,
        "is_recurring_cluster": cluster["is_recurring"],
        "active_dates": cluster["active_dates"],
        "active_months": cluster["active_months"],
        "open_or_reopened": sev_meta["open_or_reopened"],
        "reopened": sev_meta["reopened"],
        "severity_keyword_hits": sev_meta["keyword_hits"],
        "ambiguous_match_count": cluster["ambiguous_match_count"],
        "historical_archive_ward_total": archive_ward_count,
        "historical_archive_category_total": archive_cat_count,
    }
    assumptions_used = [
        {
            "factor": "infrastructure_criticality",
            "value": crit_val,
            "is_infrastructure_category": is_infra,
            "rationale": crit_note,
        },
        {
            "factor": "environmental_exposure",
            "value": env_val,
            "measured_signal": env_measured,
            "rationale": env_note,
        },
    ]

    why_parts = [
        f"{distinct_cnt} distinct {', '.join(cluster['source_ids'])} complaint(s) in {cluster['ward']} ({cluster['category']})",
        f"{sev_meta['open_or_reopened']} open/reopened" if sev_meta["open_or_reopened"] > 0 else "no open/reopened records in cluster",
        f"criticality taxonomy weight {crit_val:.2f}",
    ]
    if archive_ward_count is not None:
        why_parts.append(f"Phase 3 historical ward volume: {archive_ward_count:,}")

    sub_text = f" ({cluster['top_subcategory']})" if cluster["top_subcategory"] else ""
    action = (
        f"Verify open field tickets for {cluster['ward']} — {cluster['category']}{sub_text} before scheduling inspection."
        if is_infra
        else f"Non-infrastructure / administrative category ({cluster['category']}); verify municipal routing outside capital maintenance."
    )

    rec_id = f"REC-{cluster['cluster_id']}"
    return {
        "recommendation_id": rec_id,
        "cluster_id": cluster["cluster_id"],
        "ward": cluster["ward"],
        "category": cluster["category"],
        "top_subcategory": cluster["top_subcategory"],
        "is_infrastructure_category": is_infra,
        "pof": pof,
        "cof": cof,
        "risk_score": risk_score,
        "risk_tier": risk_tier,
        "components": parts,
        "contributions_pct": contributions_pct,
        "measured_inputs": measured_inputs,
        "assumptions_used": assumptions_used,
        "missing_evidence": missing_evidence,
        "confidence_score": confidence_score,
        "confidence_level": confidence_level,
        "requires_municipal_verification": True,
        "why_prioritized": "; ".join(why_parts) + ".",
        "recommended_action": action,
        "source_provenance": {
            "source_ids": cluster["source_ids"],
            "sample_complaint_ids": cluster["sample_complaint_ids"],
            "earliest_date": cluster["earliest_date"],
            "latest_date": cluster["latest_date"],
        },
    }


def build_risk_intelligence(
    city: str = "Bengaluru",
    *,
    ward: str | None = None,
    category: str | None = None,
    limit: int | None = 50,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
    csv_path: Path = SOURCES_CSV,
) -> dict[str, Any]:
    """Compute transparent, city-isolated infrastructure risk intelligence without fabricating evidence."""
    cdir = processed_dir / city_slug(city)
    raw_complaints = _read_json(cdir / "complaints.json", default=[])
    if not isinstance(raw_complaints, list):
        raw_complaints = []

    if not raw_complaints:
        return {
            "city": city,
            "empty": True,
            "empty_reason": f"No verified municipal complaint records have been ingested for {city} to compute risk intelligence.",
            "methodology": {
                "formula": "Risk = PoF (1..5) x CoF (1..5), max 25.0",
                "predictive_claim": False,
                "disclaimer": "Heuristic prioritization score only; not a calibrated failure-prediction model and requires municipal verification.",
            },
            "recurrence_summary": {
                "raw_input_records": 0,
                "deduplicated_records": 0,
                "duplicate_submissions_collapsed": 0,
                "recurring_cluster_count": 0,
                "ambiguous_records": 0,
            },
            "hotspot_summary": {
                "spatial_mode": "unavailable",
                "geolocated_records": 0,
                "authoritative_boundaries": [],
                "coordinates_fabricated": False,
                "hotspots": [],
            },
            "recommendations": [],
            "facets": {"wards": [], "categories": []},
            "generated_at": utc_now_iso(),
        }

    # Optional read-only Phase 3 archive marginal context (never fabricated cross-tabs)
    wards_doc = _read_json(cdir / "ward_statistics.json", default={})
    cats_doc = _read_json(cdir / "category_statistics.json", default={})
    archive_ward_map = {
        _norm(w.get("ward")): int(w.get("count") or 0)
        for w in (wards_doc.get("all_wards") or [])
        if isinstance(w, dict) and w.get("ward")
    }
    archive_cat_map = {
        _norm(c.get("category")): int(c.get("count") or 0)
        for c in (cats_doc.get("categories") or [])
        if isinstance(c, dict) and c.get("category")
    }

    rec_res = detect_recurring_complaints(raw_complaints)
    clean_records = rec_res["clean_records"]
    hotspot_res = detect_hotspots(clean_records, city=city, processed_dir=processed_dir)

    clusters = rec_res["recurring_clusters"]
    max_cnt = max((c["distinct_complaints"] for c in clusters), default=1)
    has_geo = hotspot_res["geolocated_records"] > 0
    has_boundaries = len(hotspot_res["authoritative_boundaries"]) > 0

    reviews_doc = load_risk_reviews(city, processed_dir=processed_dir)
    reviews_map = reviews_doc.get("reviews", {})

    scored_all: list[dict[str, Any]] = []
    for cl in clusters:
        scored = _score_cluster(
            cl,
            max_cluster_count=max_cnt,
            has_geo=has_geo,
            has_boundaries=has_boundaries,
            archive_ward_count=archive_ward_map.get(_norm(cl["ward"])),
            archive_cat_count=archive_cat_map.get(_norm(cl["category"])),
        )
        rev = reviews_map.get(scored["recommendation_id"])
        scored["official_review"] = rev if isinstance(rev, dict) else None
        scored["verification_status"] = (
            rev["decision"] if isinstance(rev, dict) and rev.get("decision") else "pending_municipal_verification"
        )
        scored["effective_risk_tier"] = (
            rev.get("adjusted_tier") or scored["risk_tier"]
            if isinstance(rev, dict)
            else scored["risk_tier"]
        )
        scored_all.append(scored)

    # Rank non-administrative infrastructure recommendations first, then highest PoF x CoF risk score
    scored_all.sort(
        key=lambda item: (
            0 if item["verification_status"] != "rejected" else 1,
            0 if item["is_infrastructure_category"] else 1,
            -item["risk_score"],
            -item["measured_inputs"]["distinct_complaints"],
            item["ward"],
        )
    )
    for idx, item in enumerate(scored_all, 1):
        item["rank"] = idx

    filtered = scored_all
    if ward:
        wl = _norm(ward)
        filtered = [r for r in filtered if _norm(r["ward"]) == wl]
    if category:
        cl_norm = _norm(category)
        filtered = [r for r in filtered if _norm(r["category"]) == cl_norm]

    recurring_only = [
        {k: v for k, v in c.items() if k != "records"}
        for c in clusters
        if c["is_recurring"]
    ]

    # Attach source license attribution summary for transparency
    sources_meta = {
        s["source_id"]: {
            "source_name": s["source_name"],
            "license_or_usage": s["license_or_usage"],
            "official_or_external": s["official_or_external"],
        }
        for s in list_merged_sources(csv_path, processed_dir=processed_dir)
        if s["city"].lower() == city.lower()
    }

    return {
        "city": city,
        "empty": False,
        "empty_reason": None,
        "generated_at": utc_now_iso(),
        "methodology": {
            "formula": "Risk = PoF (1..5) x CoF (1..5), max 25.0",
            "pof_weights": {"recurrence": 0.55, "severity_evidence": 0.45},
            "cof_weights": {"infrastructure_criticality": 0.65, "environmental_exposure": 0.35},
            "predictive_claim": False,
            "disclaimer": (
                "Explainable heuristic triage score grounded in normalized complaints and explicit taxonomy weights. "
                "Does NOT assert predictive accuracy and MUST undergo municipal field verification before execution."
            ),
        },
        "recurrence_summary": {
            "raw_input_records": rec_res["raw_input_records"],
            "deduplicated_records": rec_res["deduplicated_records"],
            "duplicate_submissions_collapsed": rec_res["duplicate_submissions_collapsed"],
            "ambiguous_records": rec_res["ambiguous_records"],
            "total_clusters": len(clusters),
            "recurring_cluster_count": len(recurring_only),
            "top_recurring_clusters": recurring_only[:25],
        },
        "hotspot_summary": {
            "spatial_mode": hotspot_res["spatial_mode"],
            "geolocated_records": hotspot_res["geolocated_records"],
            "total_records": hotspot_res["total_records"],
            "authoritative_boundaries": hotspot_res["authoritative_boundaries"],
            "coordinates_fabricated": False,
            "limitation_note": hotspot_res["limitation_note"],
            "hotspots": hotspot_res["hotspots"][:25],
        },
        "recommendations": filtered[:limit] if limit is not None else filtered,
        "total_recommendations": len(filtered),
        "sources_provenance": sources_meta,
        "facets": {
            "wards": sorted({item["ward"] for item in scored_all}),
            "categories": sorted({item["category"] for item in scored_all}),
        },
    }
