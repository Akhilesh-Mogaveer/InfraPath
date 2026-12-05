"""City-isolated municipal storage, filtered querying, analytics, and CSV export."""
from __future__ import annotations

import csv
import io
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from ..repository import ROOT
from .collectors import RAW_MUNICIPAL_DIR, collect_source
from .normalizer import (
    deduplicate_records,
    normalize_complaint_rows,
    normalize_ward_aggregate_rows,
)
from .sources import (
    OVERRIDES_JSON,
    SOURCES_CSV,
    city_slug,
    get_merged_source,
    list_merged_sources,
    utc_now_iso,
)
from .validators import DEFAULT_MAX_HTTP_BYTES, validate_source

PROCESSED_MUNICIPAL_DIR = ROOT / "data" / "processed" / "municipal"

CSV_EXPORT_FIELDS = (
    "record_uid",
    "city",
    "municipality",
    "source_id",
    "complaint_id",
    "category",
    "subcategory",
    "description",
    "location",
    "grievance_date",
    "ward",
    "status",
    "latitude",
    "longitude",
    "ambiguous_match",
)

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_cell(val: Any, *, field_name: str = "") -> Any:
    """Neutralize spreadsheet formula injection payloads in exported CSV cells."""
    if val is None:
        return ""
    if field_name in ("latitude", "longitude") and isinstance(val, (int, float)):
        return val
    text = str(val)
    if text.startswith(_FORMULA_PREFIXES):
        return f"'{text}"
    return text


def _city_dir(city: str, processed_dir: Path = PROCESSED_MUNICIPAL_DIR) -> Path:
    return processed_dir / city_slug(city)


def _read_json_list(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    return data if isinstance(data, list) else []


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def ingest_source(
    source_id: str,
    *,
    client: Any = None,
    validate_first: bool = True,
    csv_path: Path = SOURCES_CSV,
    overrides_path: Path = OVERRIDES_JSON,
    raw_dir: Path = RAW_MUNICIPAL_DIR,
    processed_dir: Path = PROCESSED_MUNICIPAL_DIR,
    allow_unlisted_host: bool = False,
    max_bytes: int = DEFAULT_MAX_HTTP_BYTES,
    max_rows: int | None = None,
) -> dict[str, Any]:
    """Validate (optional), collect, normalize, deduplicate, and store a municipal source separately."""
    pre_source = get_merged_source(source_id, csv_path=csv_path, overrides_path=overrides_path, processed_dir=processed_dir)
    if pre_source.get("record_kind") == "reference_metadata" or pre_source.get("is_reference_only"):
        raise PermissionError(
            f"Source {source_id} is official reference metadata only and cannot be ingested into complaint records."
        )
    if pre_source.get("record_kind") in ("lookup_only", "auth_required", "portal_unavailable", "no_bulk_dataset"):
        raise PermissionError(
            f"Source {source_id} ({pre_source.get('classification')}) is not approved for automated bulk ingestion."
        )

    if validate_first:
        val = validate_source(
            source_id,
            client=client,
            csv_path=csv_path,
            overrides_path=overrides_path,
            allow_unlisted_host=allow_unlisted_host,
            max_bytes=max_bytes,
        )
        if not val.approved:
            raise PermissionError(
                f"Source {source_id} failed pre-approval validation ({val.validation_status}): {'; '.join(val.errors)}"
            )

    source = get_merged_source(source_id, csv_path=csv_path, overrides_path=overrides_path, processed_dir=processed_dir)
    artifact = collect_source(source, client=client, raw_dir=raw_dir, max_bytes=max_bytes, max_rows=max_rows)
    cdir = _city_dir(source["city"], processed_dir)

    if artifact.record_kind == "ward_aggregate":
        target_path = cdir / "ward_aggregates.json"
        existing = _read_json_list(target_path)
        incoming, norm_pii_cols = normalize_ward_aggregate_rows(artifact.rows, source=source)
    else:
        target_path = cdir / "complaints.json"
        existing = _read_json_list(target_path)
        incoming, norm_pii_cols = normalize_complaint_rows(artifact.rows, source=source)

    pii_cols = sorted(set(artifact.pii_excluded_columns) | set(norm_pii_cols))
    merged, duplicates_skipped = deduplicate_records(incoming, existing)
    _write_json(target_path, merged)

    runs_path = cdir / "ingestion_runs.json"
    runs = _read_json_list(runs_path)
    run_entry = {
        "source_id": source_id,
        "city": source["city"],
        "record_kind": artifact.record_kind,
        "adapter_type": artifact.adapter_type,
        "fetched_at": artifact.fetched_at,
        "downloaded_bytes": artifact.downloaded_bytes,
        "total_source_rows": artifact.total_source_rows,
        "sample_limit": max_rows,
        "raw_rows": len(artifact.rows),
        "normalized_rows": len(incoming),
        "duplicates_skipped": duplicates_skipped,
        "total_stored": len(merged),
        "pii_excluded_columns": pii_cols,
        "sha256": artifact.sha256,
        "raw_path": str(artifact.raw_path),
    }
    runs.append(run_entry)
    _write_json(runs_path, runs)
    return run_entry


def load_city_data(
    city: str = "Bengaluru",
    *,
    processed_dir: Path = PROCESSED_MUNICIPAL_DIR,
) -> dict[str, Any]:
    """Load strictly city-isolated complaint records, ward aggregates, and ingestion runs."""
    cdir = _city_dir(city, processed_dir)
    return {
        "city": city,
        "complaints": _read_json_list(cdir / "complaints.json"),
        "ward_aggregates": _read_json_list(cdir / "ward_aggregates.json"),
        "runs": _read_json_list(cdir / "ingestion_runs.json"),
    }


def filter_complaints(
    records: list[dict[str, Any]],
    *,
    source_id: str | None = None,
    category: str | None = None,
    ward: str | None = None,
    status: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    q: str | None = None,
) -> list[dict[str, Any]]:
    """Apply multi-facet filtering to normalized complaint records."""
    out = records
    if source_id:
        out = [
            r for r in out
            if (r.get("source_id") or "") == source_id
            or source_id in (r.get("source_ids") or [])
        ]
    if category:
        cat_l = category.strip().lower()
        out = [r for r in out if (r.get("category") or "").lower() == cat_l]
    if ward:
        ward_l = ward.strip().lower()
        out = [r for r in out if (r.get("ward") or "").lower() == ward_l]
    if status:
        st_l = status.strip().lower()
        out = [r for r in out if (r.get("status") or "").lower() == st_l]
    if date_from:
        out = [r for r in out if (r.get("grievance_date") or "") >= date_from]
    if date_to:
        out = [r for r in out if (r.get("grievance_date") or "") and r["grievance_date"] <= date_to]
    if q:
        ql = q.strip().lower()
        out = [
            r
            for r in out
            if ql in (r.get("complaint_id") or "").lower()
            or ql in (r.get("category") or "").lower()
            or ql in (r.get("subcategory") or "").lower()
            or ql in (r.get("description") or "").lower()
            or ql in (r.get("location") or "").lower()
            or ql in (r.get("ward") or "").lower()
            or ql in (r.get("status") or "").lower()
        ]
    return out


def build_summary(
    city: str = "Bengaluru",
    *,
    csv_path: Path = SOURCES_CSV,
    overrides_path: Path = OVERRIDES_JSON,
    processed_dir: Path = PROCESSED_MUNICIPAL_DIR,
) -> dict[str, Any]:
    """Build city-isolated summary statistics with explicit empty-state metadata."""
    sources = [
        s
        for s in list_merged_sources(csv_path, overrides_path, processed_dir=processed_dir)
        if s["city"].lower() == city.lower()
    ]
    data = load_city_data(city, processed_dir=processed_dir)
    complaints = data["complaints"]
    aggregates = data["ward_aggregates"]
    runs = data["runs"]

    geolocated = sum(1 for r in complaints if r.get("latitude") is not None and r.get("longitude") is not None)
    empty = len(complaints) == 0 and len(aggregates) == 0
    return {
        "city": city,
        "empty": empty,
        "empty_reason": (
            f"No validated municipal records have been ingested for {city} yet. Validate and ingest an approved source to populate this dashboard."
            if empty
            else None
        ),
        "total_records": len(complaints),
        "ward_aggregate_count": len(aggregates),
        "ward_count": len({r["ward"] for r in complaints if r.get("ward")}),
        "category_count": len({r["category"] for r in complaints if r.get("category")}),
        "geolocated_count": geolocated,
        "has_geo": geolocated > 0,
        "total_sources": len(sources),
        "verified_sources": sum(
            1 for s in sources if s["validation_status"] == "verified" and not s.get("is_reference_only")
        ),
        "blocked_sources": sum(
            1 for s in sources if s["validation_status"] in ("blocked", "auth_required")
        ),
        "unavailable_sources": sum(
            1 for s in sources if s["validation_status"] in ("unavailable", "failed")
        ),
        "official_connections_count": sum(1 for s in sources if s.get("source_category") == "official_connection"),
        "official_reference_count": sum(1 for s in sources if s.get("source_category") == "official_reference"),
        "external_datasets_count": sum(1 for s in sources if s.get("source_category") == "external_dataset"),
        "last_ingested_at": runs[-1]["fetched_at"] if runs else None,
        "checked_at": utc_now_iso(),
    }


def _top_counts(counter: Counter[str], limit: int = 12) -> list[dict[str, Any]]:
    return [{"label": k, "count": v} for k, v in counter.most_common(limit)]


def build_analytics(
    city: str = "Bengaluru",
    *,
    processed_dir: Path = PROCESSED_MUNICIPAL_DIR,
    **filters: str | None,
) -> dict[str, Any]:
    """Compute filtered municipal analytics without fabricating empty metrics."""
    data = load_city_data(city, processed_dir=processed_dir)
    filtered = filter_complaints(data["complaints"], **filters)
    aggregates = data["ward_aggregates"]
    if filters.get("source_id"):
        aggregates = [a for a in aggregates if a.get("source_id") == filters["source_id"]]
    if filters.get("ward"):
        wl = filters["ward"].strip().lower()
        aggregates = [a for a in aggregates if (a.get("ward") or "").lower() == wl]

    by_category = Counter(r.get("category") or "Uncategorized" for r in filtered)
    by_status = Counter(r.get("status") or "Unknown" for r in filtered)
    by_ward = Counter(r.get("ward") or "Unknown ward" for r in filtered)
    by_source = Counter(r.get("source_id") or "Unknown" for r in filtered)
    by_month_map: dict[str, int] = defaultdict(int)
    geo_points: list[dict[str, Any]] = []

    for r in filtered:
        gd = r.get("grievance_date") or ""
        if len(gd) >= 7:
            by_month_map[gd[:7]] += 1
        if r.get("latitude") is not None and r.get("longitude") is not None:
            geo_points.append(
                {
                    "record_uid": r["record_uid"],
                    "complaint_id": r.get("complaint_id"),
                    "category": r.get("category"),
                    "ward": r.get("ward"),
                    "status": r.get("status"),
                    "lat": r["latitude"],
                    "lon": r["longitude"],
                }
            )

    by_month = [{"month": m, "count": by_month_map[m]} for m in sorted(by_month_map)]
    empty = len(filtered) == 0 and len(aggregates) == 0
    return {
        "city": city,
        "empty": empty,
        "total_filtered": len(filtered),
        "has_geo": len(geo_points) > 0,
        "geolocated_count": len(geo_points),
        "geolocated_points": geo_points[:500],
        "by_category": _top_counts(by_category, 15),
        "by_status": _top_counts(by_status, 10),
        "by_ward": _top_counts(by_ward, 15),
        "by_source": _top_counts(by_source, 10),
        "by_month": by_month,
        "ward_aggregates": sorted(aggregates, key=lambda a: -a.get("complaint_count", 0))[:25],
    }


def query_records(
    city: str = "Bengaluru",
    *,
    page: int = 1,
    page_size: int = 25,
    processed_dir: Path = PROCESSED_MUNICIPAL_DIR,
    **filters: str | None,
) -> dict[str, Any]:
    """Return paginated municipal complaint records plus filter facets and empty-state info."""
    data = load_city_data(city, processed_dir=processed_dir)
    all_records = data["complaints"]
    filtered = filter_complaints(all_records, **filters)
    filtered.sort(key=lambda r: (r.get("grievance_date") or "", r.get("record_uid") or ""), reverse=True)

    total = len(filtered)
    total_pages = max(1, (total + page_size - 1) // page_size) if total else 0
    safe_page = min(max(1, page), total_pages) if total_pages else 1
    start = (safe_page - 1) * page_size
    items = filtered[start : start + page_size]

    has_geo = any(r.get("latitude") is not None and r.get("longitude") is not None for r in filtered)
    return {
        "city": city,
        "empty": total == 0,
        "total": total,
        "page": safe_page,
        "page_size": page_size,
        "total_pages": total_pages,
        "has_geo": has_geo,
        "items": items,
        "facets": {
            "sources": sorted({r["source_id"] for r in all_records if r.get("source_id")}),
            "categories": sorted({r["category"] for r in all_records if r.get("category")}),
            "wards": sorted({r["ward"] for r in all_records if r.get("ward")}),
            "statuses": sorted({r["status"] for r in all_records if r.get("status")}),
        },
    }


def export_records_csv(
    city: str = "Bengaluru",
    *,
    processed_dir: Path = PROCESSED_MUNICIPAL_DIR,
    **filters: str | None,
) -> str:
    """Serialize filtered normalized complaint records to CSV with zero PII and formula neutralization."""
    data = load_city_data(city, processed_dir=processed_dir)
    filtered = filter_complaints(data["complaints"], **filters)
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=list(CSV_EXPORT_FIELDS), extrasaction="ignore")
    writer.writeheader()
    for rec in filtered:
        writer.writerow({k: sanitize_csv_cell(rec.get(k, ""), field_name=k) for k in CSV_EXPORT_FIELDS})
    return buf.getvalue()


_PROFILING_FILES = (
    "monthly_trends.json",
    "ward_statistics.json",
    "category_statistics.json",
    "status_statistics.json",
    "data_quality_metrics.json",
)


def _read_json_dict(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _is_operational_year_or_month(key: str) -> bool:
    if not key or len(key) < 4 or not key[:4].isdigit():
        return False
    yr = int(key[:4])
    return 2010 <= yr <= 2027


def build_profiling_analytics(
    city: str = "Bengaluru",
    *,
    date_from: str | None = None,
    date_to: str | None = None,
    ward: str | None = None,
    category: str | None = None,
    status: str | None = None,
    include_anomaly_dates: bool = False,
    processed_dir: Path = PROCESSED_MUNICIPAL_DIR,
) -> dict[str, Any]:
    """Return city-isolated Phase 3 verified aggregate analytics with honest filter semantics."""
    cdir = _city_dir(city, processed_dir)
    monthly = _read_json_dict(cdir / "monthly_trends.json")
    wards_doc = _read_json_dict(cdir / "ward_statistics.json")
    cats_doc = _read_json_dict(cdir / "category_statistics.json")
    status_doc = _read_json_dict(cdir / "status_statistics.json")
    dq_doc = _read_json_dict(cdir / "data_quality_metrics.json")

    if not all([monthly, wards_doc, cats_doc, status_doc, dq_doc]):
        return {
            "city": city,
            "empty": True,
            "empty_reason": f"No verified Phase 3 profiling aggregates exist for {city}.",
            "overview": None,
            "temporal": {"by_year": [], "by_month": [], "filtered_total": 0},
            "wards": {"unique_ward_count": 0, "top_wards": [], "all_wards": [], "zones": [], "proposed_canonical_mapping_for_review": []},
            "categories": {"unique_category_count": 0, "categories": [], "top_subcategories": []},
            "statuses": {"status_distribution": [], "grouped_summary": {}, "grievance_modes": []},
            "geographic": {"spatial_analysis_possible": False, "geolocated_record_count": 0, "geolocated_pct": 0.0, "notes": f"No spatial dataset loaded for {city}."},
            "privacy_audit": None,
            "facets": {"wards": [], "categories": [], "statuses": []},
            "available_reports": [],
        }

    assert monthly and wards_doc and cats_doc and status_doc and dq_doc

    # Temporal filtering (real exact slice on monthly_trends)
    raw_months = list(monthly.get("by_month") or [])
    raw_years = list(monthly.get("by_year") or [])
    months_filtered = raw_months if include_anomaly_dates else [m for m in raw_months if _is_operational_year_or_month(str(m.get("month") or ""))]
    years_filtered = raw_years if include_anomaly_dates else [y for y in raw_years if _is_operational_year_or_month(str(y.get("year") or ""))]

    from_ym = date_from[:7] if date_from and len(date_from) >= 7 else None
    to_ym = date_to[:7] if date_to and len(date_to) >= 7 else None
    if from_ym:
        months_filtered = [m for m in months_filtered if str(m.get("month") or "") >= from_ym]
        years_filtered = [y for y in years_filtered if str(y.get("year") or "") >= from_ym[:4]]
    if to_ym:
        months_filtered = [m for m in months_filtered if str(m.get("month") or "") <= to_ym]
        years_filtered = [y for y in years_filtered if str(y.get("year") or "") <= to_ym[:4]]

    # Exact marginal highlighting / filtering across ward, category, status without fabricating cross-tabs
    all_wards = list(wards_doc.get("all_wards") or [])
    ward_l = ward.strip().lower() if ward else None
    matched_wards = [w for w in all_wards if (w.get("ward") or "").lower() == ward_l] if ward_l else list(wards_doc.get("top_wards") or [])[:20]

    all_cats = list(cats_doc.get("categories") or [])
    all_subs = list(cats_doc.get("top_subcategories") or [])
    cat_l = category.strip().lower() if category else None
    matched_cats = [c for c in all_cats if (c.get("category") or "").lower() == cat_l] if cat_l else all_cats
    matched_subs = [s for s in all_subs if (s.get("category") or "").lower() == cat_l] if cat_l else all_subs

    all_statuses = list(status_doc.get("status_distribution") or [])
    st_l = status.strip().lower() if status else None
    matched_statuses = [s for s in all_statuses if (s.get("status") or "").lower() == st_l] if st_l else all_statuses

    active_cross_filters = [
        name
        for name, val in (("date", from_ym or to_ym), ("ward", ward_l), ("category", cat_l), ("status", st_l))
        if val
    ]

    report_md_exists = (cdir / "BBMP_SAHAAYA_PROFILING_REPORT.md").exists()
    available_reports = [
        {"id": "monthly_trends", "label": "Monthly & Yearly Trends", "formats": ["csv", "json"]},
        {"id": "ward_statistics", "label": "Ward Statistics", "formats": ["csv", "json"]},
        {"id": "category_statistics", "label": "Category & Subcategory Statistics", "formats": ["csv", "json"]},
        {"id": "status_statistics", "label": "Status & Mode Statistics", "formats": ["csv", "json"]},
        {"id": "data_quality_metrics", "label": "Data Quality & Privacy Metrics", "formats": ["json"]},
    ]
    if report_md_exists:
        available_reports.append({"id": "profiling_report", "label": "Full Phase 3 Profiling Report", "formats": ["md"]})

    return {
        "city": city,
        "empty": False,
        "empty_reason": None,
        "source_id": monthly.get("source_id"),
        "generated_at": monthly.get("generated_at"),
        "filter_note": (
            "Temporal range filters monthly/yearly trends directly; ward, category, and status panels show verified marginal totals without fabricated multi-dimensional cross-tabulations."
            if active_cross_filters
            else None
        ),
        "overview": {
            "total_records": monthly.get("total_records", 0),
            "earliest_operational_date": monthly.get("earliest_operational_date"),
            "latest_operational_date": monthly.get("latest_operational_date"),
            "earliest_raw_date": monthly.get("earliest_raw_date"),
            "latest_raw_date": monthly.get("latest_raw_date"),
            "missing_dates": monthly.get("missing_dates", 0),
            "invalid_format_dates": monthly.get("invalid_format_dates", 0),
            "out_of_range_dates": monthly.get("out_of_range_dates", 0),
            "unique_ward_count": wards_doc.get("unique_ward_count", 0),
            "missing_ward_count": wards_doc.get("missing_ward_count", 0),
            "unique_category_count": cats_doc.get("unique_category_count", 0),
            "unique_subcategory_pairs": cats_doc.get("unique_subcategory_pairs", 0),
            "unique_status_count": status_doc.get("unique_status_count", 0),
            "missing_status_count": status_doc.get("missing_status_count", 0),
            "duplicates": dq_doc.get("duplicates", {}),
            "performance": dq_doc.get("performance", {}),
        },
        "temporal": {
            "include_anomaly_dates": include_anomaly_dates,
            "anomaly_dates_count": monthly.get("out_of_range_dates", 0),
            "filtered_month_total": sum(int(m.get("count") or 0) for m in months_filtered),
            "by_year": years_filtered,
            "by_month": months_filtered,
        },
        "wards": {
            "unique_ward_count": wards_doc.get("unique_ward_count", 0),
            "missing_ward_count": wards_doc.get("missing_ward_count", 0),
            "collision_group_count": len(wards_doc.get("punctuation_casing_collisions") or []),
            "top_wards": matched_wards,
            "zones": list(wards_doc.get("zones") or []),
            "proposed_canonical_mapping_for_review": list(wards_doc.get("proposed_canonical_mapping_for_review") or []),
        },
        "categories": {
            "unique_category_count": cats_doc.get("unique_category_count", 0),
            "missing_category_count": cats_doc.get("missing_category_count", 0),
            "unique_subcategory_pairs": cats_doc.get("unique_subcategory_pairs", 0),
            "categories": matched_cats,
            "top_subcategories": matched_subs,
        },
        "statuses": {
            "unique_status_count": status_doc.get("unique_status_count", 0),
            "missing_status_count": status_doc.get("missing_status_count", 0),
            "status_distribution": matched_statuses,
            "full_status_distribution": all_statuses,
            "grouped_summary": status_doc.get("grouped_summary", {}),
            "grievance_modes": list(status_doc.get("grievance_modes") or []),
            "resolution_note": "Observed raw statuses from Sahaaya 2.0 ('Closed' and 'Resolved' reported separately; resolution durations cannot be derived without close timestamps).",
        },
        "geographic": dq_doc.get("geographic", {}),
        "privacy_audit": dq_doc.get("privacy_audit", {}),
        "facets": {
            "wards": sorted(str(w.get("ward")) for w in all_wards if w.get("ward") and w.get("ward") != "[EMPTY]"),
            "categories": [str(c.get("category")) for c in all_cats if c.get("category") and c.get("category") != "[EMPTY]"],
            "statuses": [str(s.get("status")) for s in all_statuses if s.get("status") and s.get("status") != "[EMPTY]"],
        },
        "available_reports": available_reports,
    }


def export_profiling_artifact(
    city: str = "Bengaluru",
    artifact: str = "monthly_trends",
    fmt: str = "json",
    *,
    processed_dir: Path = PROCESSED_MUNICIPAL_DIR,
) -> tuple[bytes, str, str]:
    """Serialize a verified Phase 3 profiling aggregate or report for safe download."""
    cdir = _city_dir(city, processed_dir)
    slug = city_slug(city)

    if artifact == "profiling_report":
        md_path = cdir / "BBMP_SAHAAYA_PROFILING_REPORT.md"
        if not md_path.exists():
            raise KeyError(f"Profiling report not available for {city}.")
        return md_path.read_bytes(), "text/markdown; charset=utf-8", f"bbmp-profiling-report-{slug}.md"

    allowed = {"monthly_trends", "ward_statistics", "category_statistics", "status_statistics", "data_quality_metrics"}
    if artifact not in allowed:
        raise ValueError(f"Unknown profiling artifact: {artifact}")
    json_path = cdir / f"{artifact}.json"
    doc = _read_json_dict(json_path)
    if doc is None:
        raise KeyError(f"Profiling artifact '{artifact}' not available for {city}.")

    if fmt == "json":
        return json_path.read_bytes(), "application/json; charset=utf-8", f"{artifact}-{slug}.json"

    if fmt != "csv":
        raise ValueError(f"Unsupported format '{fmt}' for '{artifact}'.")

    buf = io.StringIO()
    if artifact == "monthly_trends":
        fields = ["month", "year", "count", "mom_delta"]
        rows = doc.get("by_month") or []
    elif artifact == "ward_statistics":
        fields = ["ward", "count"]
        rows = doc.get("all_wards") or []
    elif artifact == "category_statistics":
        fields = ["category", "count", "share_pct"]
        rows = doc.get("categories") or []
    elif artifact == "status_statistics":
        fields = ["status", "count", "share_pct"]
        rows = doc.get("status_distribution") or []
    else:
        raise ValueError("CSV export is not supported for nested data_quality_metrics; use json.")

    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        writer.writerow({k: sanitize_csv_cell(row.get(k, ""), field_name=k) for k in fields})
    return buf.getvalue().encode("utf-8"), "text/csv; charset=utf-8", f"{artifact}-{slug}.csv"
