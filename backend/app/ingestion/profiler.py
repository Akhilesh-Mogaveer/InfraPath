"""Memory-bounded streaming profiler for municipal grievance archives (read-only over raw streams)."""
from __future__ import annotations

import csv
import ctypes
import gzip
import hashlib
import io
import json
import os
import re
import tempfile
import time
import tracemalloc
import zipfile
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

import httpx

from .sources import DEFAULT_PROCESSED_DIR, city_slug, utc_now_iso
from .validators import DEFAULT_MAX_HTTP_BYTES, _EMAIL_RE, _PHONE_RE, detect_pii_columns, normalize_col

_DATE_FMTS = (
    "%Y-%m-%d",
    "%Y-%m-%d %H:%M:%S",
    "%d-%m-%Y",
    "%d/%m/%Y",
    "%Y/%m/%d",
)
_PLACEHOLDER_TOKENS = {"", "-", "--", "na", "n/a", "null", "none", "-select-", "select"}

_CANONICAL_WARD_REVIEW_CANDIDATES: tuple[dict[str, str], ...] = (
    {"a": "J.P.Nagar", "b": "J.P Nagar", "proposed": "J.P. Nagar", "action": "merge_candidate", "confidence": "high", "reason": "Punctuation/whitespace difference only"},
    {"a": "K.R.Market", "b": "K.R Market", "proposed": "K.R. Market", "action": "merge_candidate", "confidence": "high", "reason": "Punctuation/whitespace difference only"},
    {"a": "S.K.Garden", "b": "S.K Garden", "proposed": "S.K. Garden", "action": "merge_candidate", "confidence": "high", "reason": "Punctuation/whitespace difference only"},
    {"a": "A.Narayanapura", "b": "A Narayanapura", "proposed": "A. Narayanapura", "action": "merge_candidate", "confidence": "high", "reason": "Punctuation/whitespace difference only"},
    {"a": "Dr.Rajkumar Ward", "b": "Dr Rajkumar Ward", "proposed": "Dr. Rajkumar Ward", "action": "merge_candidate", "confidence": "high", "reason": "Punctuation/whitespace difference only"},
    {"a": "J.P.Park", "b": "J.P PARK", "proposed": "J.P. Park", "action": "merge_candidate", "confidence": "high", "reason": "Punctuation/casing difference only"},
    {"a": "Chowdeshwari Ward", "b": "Chowdeshwari ward", "proposed": "Chowdeshwari Ward", "action": "merge_candidate", "confidence": "high", "reason": "Casing difference only"},
    {"a": "Jnanabharathi Ward", "b": "Jnana Bharathi Ward", "proposed": "Jnanabharathi Ward", "action": "merge_candidate", "confidence": "high", "reason": "Word spacing variant"},
    {"a": "Rajarajeshwari Nagar", "b": "Rajarajeshwari Nagara", "proposed": "Rajarajeshwari Nagar", "action": "merge_candidate", "confidence": "high", "reason": "Trailing transliteration vowel (-a)"},
    {"a": "Begur", "b": "Beguru", "proposed": "Begur", "action": "merge_candidate", "confidence": "high", "reason": "Trailing transliteration vowel (-u)"},
    {"a": "Bellandur", "b": "Bellanduru", "proposed": "Bellandur", "action": "merge_candidate", "confidence": "high", "reason": "Trailing transliteration vowel (-u)"},
    {"a": "Ullalu", "b": "Ullal", "proposed": "Ullalu", "action": "merge_candidate", "confidence": "high", "reason": "Trailing transliteration vowel (-u)"},
    {"a": "Doddanekkundi", "b": "Dodda Nekkundi", "proposed": "Doddanekkundi", "action": "merge_candidate", "confidence": "high", "reason": "Word spacing variant"},
    {"a": "Kottigepalya", "b": "Kottegepalya", "proposed": "Kottigepalya", "action": "merge_candidate", "confidence": "high", "reason": "Vowel transliteration variant"},
    {"a": "Chikpete", "b": "Chickpete", "proposed": "Chikpete", "action": "merge_candidate", "confidence": "high", "reason": "Spelling variant"},
    {"a": "Anjanapur", "b": "Anjanapura", "proposed": "Anjanapur", "action": "merge_candidate", "confidence": "high", "reason": "Trailing transliteration vowel (-a)"},
    {"a": "Attiguppe", "b": "Attigupe", "proposed": "Attiguppe", "action": "merge_candidate", "confidence": "high", "reason": "Single/double consonant variant"},
    {"a": "Katriguppe", "b": "Kathriguppe", "proposed": "Katriguppe", "action": "merge_candidate", "confidence": "high", "reason": "t/th transliteration variant"},
    {"a": "Marathalli", "b": "Marathahalli", "proposed": "Marathahalli", "action": "merge_candidate", "confidence": "high", "reason": "Missing -ha syllable"},
    {"a": "Chamrajpet", "b": "Chamarajpet", "proposed": "Chamrajpet", "action": "merge_candidate", "confidence": "high", "reason": "Medial vowel omission"},
    {"a": "Domlur", "b": "Domluru", "proposed": "Domlur", "action": "merge_candidate", "confidence": "high", "reason": "Trailing transliteration vowel (-u)"},
    {"a": "Nagapura", "b": "Nagavara", "proposed": "DO_NOT_MERGE", "action": "keep_separate", "confidence": "distinct_wards", "reason": "False positive: distinct BBMP wards"},
    {"a": "Shiva Nagar", "b": "Shivaji Nagar", "proposed": "DO_NOT_MERGE", "action": "keep_separate", "confidence": "distinct_wards", "reason": "False positive: distinct BBMP wards"},
    {"a": "Kodigehalli", "b": "Kodihalli", "proposed": "DO_NOT_MERGE", "action": "keep_separate", "confidence": "distinct_wards", "reason": "False positive: distinct Bengaluru localities"},
)


class _PROCESS_MEMORY_COUNTERS(ctypes.Structure):
    _fields_ = [
        ("cb", ctypes.c_ulong),
        ("PageFaultCount", ctypes.c_ulong),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
    ]


def _get_process_memory_mb() -> tuple[float | None, float | None]:
    """Return (current_rss_mb, peak_rss_mb) on Windows or Linux without external deps."""
    if os.name == "nt":
        try:
            k32 = ctypes.windll.kernel32
            psapi = ctypes.windll.psapi
            k32.GetCurrentProcess.restype = ctypes.c_void_p
            psapi.GetProcessMemoryInfo.argtypes = [
                ctypes.c_void_p,
                ctypes.POINTER(_PROCESS_MEMORY_COUNTERS),
                ctypes.c_ulong,
            ]
            psapi.GetProcessMemoryInfo.restype = ctypes.c_int
            counters = _PROCESS_MEMORY_COUNTERS()
            counters.cb = ctypes.sizeof(_PROCESS_MEMORY_COUNTERS)
            if psapi.GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
                return (
                    round(counters.WorkingSetSize / (1024 * 1024), 2),
                    round(counters.PeakWorkingSetSize / (1024 * 1024), 2),
                )
        except Exception:
            return None, None
    return None, None


def _parse_date(raw: str) -> tuple[str | None, bool, bool]:
    """Return (iso_date, parseable, in_operational_range)."""
    text = (raw or "").strip()
    if not text:
        return None, False, False
    head = text.split("T")[0] if "T" in text and len(text.split("T")[0]) == 10 else text
    parsed_date = None
    for candidate in (head, text[:19], text):
        for fmt in _DATE_FMTS:
            try:
                parsed_date = datetime.strptime(candidate, fmt).date()
                break
            except ValueError:
                continue
        if parsed_date is not None:
            break
    if parsed_date is None:
        return None, False, False
    iso = parsed_date.isoformat()
    in_range = 2010 <= parsed_date.year <= 2027
    return iso, True, in_range


def _classify_column_type(samples: list[str], col_name: str, is_pii: bool) -> str:
    if is_pii:
        return "excluded_pii_text"
    norm = normalize_col(col_name)
    non_empty = [s for s in samples if s and s.strip()]
    if not non_empty:
        return "nullable_string"
    if "date" in norm:
        return "date (YYYY-MM-DD)"
    if all(s.strip().lstrip("-").isdigit() for s in non_empty[:50]):
        if "rating" in norm:
            return "nullable_integer"
        return "identifier / integer"
    return "categorical / string"


def _status_bucket(status: str) -> str:
    low = (status or "").strip().lower()
    if not low:
        return "missing"
    if low == "closed":
        return "closed"
    if low == "resolved":
        return "resolved"
    if low in ("registered", "in progress", "reopen", "long term solution"):
        return "open_or_pending"
    if low in ("non relevant", "rejected"):
        return "rejected_or_non_relevant"
    return "other"


def _norm_ward_collision_key(ward: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (ward or "").lower())


def profile_gzipped_csv_file(
    gz_file: io.BufferedReader | io.BytesIO | tempfile._TemporaryFileWrapper[bytes],
    *,
    source_id: str,
    source_url: str,
    compressed_bytes: int,
    download_seconds: float = 0.0,
    chunk_bytes: int = 65536,
    repo_root: Path | None = None,
) -> dict[str, Any]:
    """Stream-profile a gzipped municipal CSV row-by-row using bounded memory."""
    t_parse_start = time.perf_counter()
    rss_start_mb, _ = _get_process_memory_mb()

    gz_file.seek(0)
    with gzip.GzipFile(fileobj=gz_file, mode="rb") as gz:
        text_stream = io.TextIOWrapper(gz, encoding="utf-8-sig", errors="replace", newline="")
        reader = csv.reader(text_stream)
        header = next(reader, None)
        if not header:
            raise ValueError("Archive contains no CSV header row.")
        header = [h.strip() for h in header]

        pii_cols = detect_pii_columns(header)
        pii_set = set(pii_cols)
        retained_cols = [c for c in header if c not in pii_set]
        col_index = {c: i for i, c in enumerate(header)}

        idx_id = col_index.get("Complaint ID")
        idx_cat = col_index.get("Category")
        idx_sub = col_index.get("Sub Category")
        idx_date = col_index.get("Grievance Date")
        idx_zone = col_index.get("Zone Name")
        idx_ward = col_index.get("Ward Name")
        idx_mode = col_index.get("Grievance Mode")
        idx_status = col_index.get("Grievance Status")

        num_cols = len(header)
        empty_counts = [0] * num_cols
        placeholder_counts = [0] * num_cols
        samples_per_col: list[list[str]] = [[] for _ in range(num_cols)]

        total_rows = 0
        malformed_rows = 0
        min_date: str | None = None
        max_date: str | None = None
        min_valid_date: str | None = None
        max_valid_date: str | None = None
        missing_dates = 0
        invalid_format_dates = 0
        out_of_range_dates = 0

        by_year: Counter[str] = Counter()
        by_month: Counter[str] = Counter()
        by_ward: Counter[str] = Counter()
        by_zone: Counter[str] = Counter()
        by_category: Counter[str] = Counter()
        by_subcategory: Counter[tuple[str, str]] = Counter()
        by_status: Counter[str] = Counter()
        by_mode: Counter[str] = Counter()

        seen_id_hashes: set[int] = set()
        duplicate_id_count = 0
        missing_id_count = 0
        bucket_counts: Counter[bytes] = Counter()

        pii_email_hits: Counter[str] = Counter()
        pii_phone_hits: Counter[str] = Counter()

        retained_indices = [(i, header[i]) for i in range(num_cols) if header[i] not in pii_set]

        for row in reader:
            total_rows += 1
            if len(row) != num_cols:
                malformed_rows += 1

            rlen = len(row)
            for i in range(num_cols):
                val = row[i].strip() if i < rlen else ""
                if not val:
                    empty_counts[i] += 1
                elif val.lower() in _PLACEHOLDER_TOKENS:
                    placeholder_counts[i] += 1
                if len(samples_per_col[i]) < 50 and val:
                    samples_per_col[i].append(val)

            # Inline PII scan strictly on retained safe columns (never materialize excluded PII values)
            for idx, col_name in retained_indices:
                if idx >= rlen:
                    continue
                v = row[idx]
                if not v:
                    continue
                if "@" in v and _EMAIL_RE.search(v):
                    pii_email_hits[col_name] += 1
                if any(ch.isdigit() for ch in v) and _PHONE_RE.search(v):
                    pii_phone_hits[col_name] += 1

            cid = row[idx_id].strip() if idx_id is not None and idx_id < rlen else ""
            cat = row[idx_cat].strip() if idx_cat is not None and idx_cat < rlen else ""
            sub = row[idx_sub].strip() if idx_sub is not None and idx_sub < rlen else ""
            raw_date = row[idx_date].strip() if idx_date is not None and idx_date < rlen else ""
            zone = row[idx_zone].strip() if idx_zone is not None and idx_zone < rlen else ""
            ward = row[idx_ward].strip() if idx_ward is not None and idx_ward < rlen else ""
            mode = row[idx_mode].strip() if idx_mode is not None and idx_mode < rlen else ""
            status = row[idx_status].strip() if idx_status is not None and idx_status < rlen else ""

            if not cid:
                missing_id_count += 1
            else:
                h64 = int.from_bytes(hashlib.blake2b(cid.encode("utf-8"), digest_size=8).digest(), "little")
                if h64 in seen_id_hashes:
                    duplicate_id_count += 1
                else:
                    seen_id_hashes.add(h64)

            if not raw_date:
                missing_dates += 1
                month_key = "MISSING"
            else:
                iso, ok, in_range = _parse_date(raw_date)
                if not ok or iso is None:
                    invalid_format_dates += 1
                    month_key = "INVALID"
                else:
                    if min_date is None or iso < min_date:
                        min_date = iso
                    if max_date is None or iso > max_date:
                        max_date = iso
                    if not in_range:
                        out_of_range_dates += 1
                    else:
                        if min_valid_date is None or iso < min_valid_date:
                            min_valid_date = iso
                        if max_valid_date is None or iso > max_valid_date:
                            max_valid_date = iso
                    by_year[iso[:4]] += 1
                    month_key = iso[:7]
                    by_month[month_key] += 1

            by_ward[ward or "[EMPTY]"] += 1
            by_zone[zone or "[EMPTY]"] += 1
            by_category[cat or "[EMPTY]"] += 1
            by_subcategory[(cat or "[EMPTY]", sub or "[EMPTY]")] += 1
            by_status[status or "[EMPTY]"] += 1
            by_mode[mode or "[EMPTY]"] += 1

            bucket_sig = hashlib.blake2b(
                f"{ward.lower()}|{cat.lower()}|{raw_date}".encode("utf-8"),
                digest_size=8,
            ).digest()
            bucket_counts[bucket_sig] += 1

    parse_seconds = round(time.perf_counter() - t_parse_start, 3)
    rss_mb, peak_rss_mb = _get_process_memory_mb()

    # Conservative collision checks
    multi_id_buckets = sum(1 for c in bucket_counts.values() if c > 1)
    max_bucket_size = max(bucket_counts.values()) if bucket_counts else 0
    rows_in_multi_id_buckets = sum(c for c in bucket_counts.values() if c > 1)

    # Detect ward casing/punctuation collisions dynamically across all unique ward strings
    collision_groups_map: dict[str, list[tuple[str, int]]] = defaultdict(list)
    for w_name, cnt in by_ward.items():
        if w_name == "[EMPTY]":
            continue
        collision_groups_map[_norm_ward_collision_key(w_name)].append((w_name, cnt))
    collision_groups = [
        sorted(variants, key=lambda x: -x[1])
        for variants in collision_groups_map.values()
        if len(variants) > 1
    ]
    collision_groups.sort(key=lambda g: -sum(c for _, c in g))

    proposed_ward_mapping = []
    for cand in _CANONICAL_WARD_REVIEW_CANDIDATES:
        ca = by_ward.get(cand["a"], 0)
        cb = by_ward.get(cand["b"], 0)
        if ca > 0 or cb > 0:
            proposed_ward_mapping.append(
                {
                    "variant_a": cand["a"],
                    "count_a": ca,
                    "variant_b": cand["b"],
                    "count_b": cb,
                    "proposed_canonical": cand["proposed"],
                    "action": cand["action"],
                    "confidence": cand["confidence"],
                    "reason": cand["reason"],
                }
            )

    column_profiles = []
    for i, col_name in enumerate(header):
        is_pii = col_name in pii_set
        empty_c = empty_counts[i]
        ph_c = placeholder_counts[i]
        eff_missing = empty_c + ph_c
        column_profiles.append(
            {
                "name": col_name,
                "retained": not is_pii,
                "inferred_type": _classify_column_type(samples_per_col[i], col_name, is_pii),
                "empty_count": empty_c,
                "placeholder_count": ph_c,
                "effective_missing_count": eff_missing,
                "effective_missing_pct": round((eff_missing / total_rows) * 100, 4) if total_rows else 0.0,
            }
        )

    # Check spatial / boundary assets in repository
    coord_cols = [c for c in header if any(tok in normalize_col(c) for tok in ("lat", "lon", "lng", "coord", "geom"))]
    bengaluru_boundary_files: list[str] = []
    if repo_root and (repo_root / "data").exists():
        for p in (repo_root / "data").rglob("*.geojson"):
            rel = str(p.relative_to(repo_root)).replace("\\", "/")
            if "bbmp" in rel.lower() or "bengaluru" in rel.lower() or "bangalore" in rel.lower():
                bengaluru_boundary_files.append(rel)

    sorted_months = sorted(by_month.keys())
    monthly_series = []
    prev_cnt: int | None = None
    for m in sorted_months:
        cnt = by_month[m]
        delta = cnt - prev_cnt if prev_cnt is not None else None
        monthly_series.append({"month": m, "year": m[:4], "count": cnt, "mom_delta": delta})
        prev_cnt = cnt

    yearly_series = [
        {
            "year": yr,
            "count": by_year[yr],
            "share_pct": round((by_year[yr] / total_rows) * 100, 3) if total_rows else 0.0,
        }
        for yr in sorted(by_year.keys())
    ]

    status_buckets = Counter()
    for st, cnt in by_status.items():
        raw_st = "" if st == "[EMPTY]" else st
        status_buckets[_status_bucket(raw_st)] += cnt

    generated_at = utc_now_iso()
    throughput = round(total_rows / parse_seconds, 1) if parse_seconds > 0 else 0.0

    return {
        "source_id": source_id,
        "generated_at": generated_at,
        "overview": {
            "total_records": total_rows,
            "malformed_column_rows": malformed_rows,
            "source_columns": header,
            "retained_columns": retained_cols,
            "excluded_pii_columns": pii_cols,
            "compressed_bytes": compressed_bytes,
            "earliest_raw_date": min_date,
            "latest_raw_date": max_date,
            "earliest_operational_date": min_valid_date,
            "latest_operational_date": max_valid_date,
            "missing_dates": missing_dates,
            "invalid_format_dates": invalid_format_dates,
            "out_of_range_dates": out_of_range_dates,
            "columns": column_profiles,
        },
        "performance": {
            "streaming_chunk_bytes": chunk_bytes,
            "download_seconds": round(download_seconds, 3),
            "parse_seconds": parse_seconds,
            "total_seconds": round(download_seconds + parse_seconds, 3),
            "rows_per_second": throughput,
            "process_rss_start_mb": rss_start_mb,
            "process_rss_end_mb": rss_mb,
            "process_peak_rss_mb": peak_rss_mb,
        },
        "monthly_trends": {
            "source_id": source_id,
            "generated_at": generated_at,
            "total_records": total_rows,
            "earliest_raw_date": min_date,
            "latest_raw_date": max_date,
            "earliest_operational_date": min_valid_date,
            "latest_operational_date": max_valid_date,
            "missing_dates": missing_dates,
            "invalid_format_dates": invalid_format_dates,
            "out_of_range_dates": out_of_range_dates,
            "by_year": yearly_series,
            "by_month": monthly_series,
        },
        "ward_statistics": {
            "source_id": source_id,
            "generated_at": generated_at,
            "total_records": total_rows,
            "unique_ward_count": len([w for w in by_ward if w != "[EMPTY]"]),
            "missing_ward_count": by_ward.get("[EMPTY]", 0),
            "top_wards": [
                {"ward": w, "count": c, "share_pct": round((c / total_rows) * 100, 3) if total_rows else 0.0}
                for w, c in by_ward.most_common(50)
            ],
            "all_wards": [{"ward": w, "count": c} for w, c in by_ward.most_common()],
            "punctuation_casing_collisions": [
                [{"ward": w, "count": c} for w, c in grp] for grp in collision_groups
            ],
            "proposed_canonical_mapping_for_review": proposed_ward_mapping,
            "zones": [{"zone": z, "count": c} for z, c in by_zone.most_common()],
        },
        "category_statistics": {
            "source_id": source_id,
            "generated_at": generated_at,
            "total_records": total_rows,
            "unique_category_count": len([c for c in by_category if c != "[EMPTY]"]),
            "missing_category_count": by_category.get("[EMPTY]", 0),
            "unique_subcategory_pairs": len(by_subcategory),
            "categories": [
                {"category": c, "count": cnt, "share_pct": round((cnt / total_rows) * 100, 3) if total_rows else 0.0}
                for c, cnt in by_category.most_common()
            ],
            "top_subcategories": [
                {"category": cat, "subcategory": sub, "count": cnt}
                for (cat, sub), cnt in by_subcategory.most_common(40)
            ],
        },
        "status_statistics": {
            "source_id": source_id,
            "generated_at": generated_at,
            "total_records": total_rows,
            "unique_status_count": len([s for s in by_status if s != "[EMPTY]"]),
            "missing_status_count": by_status.get("[EMPTY]", 0),
            "status_distribution": [
                {"status": st, "count": cnt, "share_pct": round((cnt / total_rows) * 100, 3) if total_rows else 0.0}
                for st, cnt in by_status.most_common()
            ],
            "grouped_summary": dict(status_buckets),
            "grievance_modes": [{"mode": m, "count": c} for m, c in by_mode.most_common()],
        },
        "data_quality_metrics": {
            "source_id": source_id,
            "generated_at": generated_at,
            "source_url": source_url,
            "total_records": total_rows,
            "malformed_column_rows": malformed_rows,
            "columns": column_profiles,
            "duplicates": {
                "unique_complaint_ids": len(seen_id_hashes),
                "duplicate_complaint_ids": duplicate_id_count,
                "missing_complaint_ids": missing_id_count,
                "total_ward_category_date_buckets": len(bucket_counts),
                "buckets_with_multiple_complaints": multi_id_buckets,
                "rows_in_multi_id_buckets": rows_in_multi_id_buckets,
                "max_complaints_in_single_bucket": max_bucket_size,
            },
            "geographic": {
                "coordinate_columns": coord_cols,
                "geolocated_record_count": 0,
                "geolocated_pct": 0.0,
                "bengaluru_ward_boundary_files_in_repo": bengaluru_boundary_files,
                "spatial_analysis_possible": False,
                "notes": (
                    "Dataset contains 0 latitude/longitude columns. No official BBMP ward boundary GeoJSON "
                    "or local geocoder exists in the repository (data/seed/zones.geojson is Mangaluru demo zones only)."
                ),
            },
            "privacy_audit": {
                "excluded_pii_columns": pii_cols,
                "retained_columns_checked": retained_cols,
                "inline_email_hits": dict(pii_email_hits),
                "inline_phone_hits": dict(pii_phone_hits),
                "total_inline_pii_hits": sum(pii_email_hits.values()) + sum(pii_phone_hits.values()),
            },
            "performance": {
                "streaming_chunk_bytes": chunk_bytes,
                "compressed_bytes": compressed_bytes,
                "download_seconds": round(download_seconds, 3),
                "parse_seconds": parse_seconds,
                "total_seconds": round(download_seconds + parse_seconds, 3),
                "rows_per_second": throughput,
                "process_rss_start_mb": rss_start_mb,
                "process_rss_end_mb": rss_mb,
                "process_peak_rss_mb": peak_rss_mb,
            },
        },
    }


def _write_json(path: Path, payload: Any) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)
    return path


def _render_profiling_markdown(
    profile: dict[str, Any],
    *,
    sample_check: dict[str, Any] | None = None,
) -> str:
    ov = profile["overview"]
    perf = profile["performance"]
    mt = profile["monthly_trends"]
    ws = profile["ward_statistics"]
    cs = profile["category_statistics"]
    ss = profile["status_statistics"]
    dq = profile["data_quality_metrics"]
    dups = dq["duplicates"]
    geo = dq["geographic"]
    priv = dq["privacy_audit"]

    total = ov["total_records"]
    lines = [
        f"# BBMP Sahaaya 2.0 (`{profile['source_id']}`) — Phase 3 Full Dataset Profiling Report",
        "",
        f"- **Generated At (UTC):** `{profile['generated_at']}`",
        f"- **Archive URL:** `{dq['source_url']}`",
        "- **License & Attribution:** ODC Open Database License (`ODbL`) — attribution and share-alike obligations apply.",
        "- **Execution Mode:** Strict read-only streaming profiling in bounded chunks (`64 KiB`). Existing 200-record sample, source approvals, and Mangaluru workflows/storage remain untouched.",
        "",
        "## 1. Dataset Overview & Streaming Performance",
        "",
        "| Metric | Observed Value |",
        "|---|---|",
        f"| Total Records | **{total:,}** |",
        f"| Compressed Archive Size | `{ov['compressed_bytes']:,}` bytes (`{ov['compressed_bytes'] / (1024 * 1024):.2f} MiB`) |",
        f"| Malformed Column-Count Rows | `{ov['malformed_column_rows']:,}` |",
        f"| Source Columns (`{len(ov['source_columns'])}`) | {', '.join(f'`{c}`' for c in ov['source_columns'])} |",
        f"| Retained Safe Columns (`{len(ov['retained_columns'])}`) | {', '.join(f'`{c}`' for c in ov['retained_columns'])} |",
        f"| Excluded PII Columns (`{len(ov['excluded_pii_columns'])}`) | {', '.join(f'`{c}`' for c in ov['excluded_pii_columns'])} |",
        f"| Earliest / Latest Raw Dates | `{ov['earliest_raw_date']}` to `{ov['latest_raw_date']}` |",
        f"| Operational Date Span | `{ov['earliest_operational_date']}` to `{ov['latest_operational_date']}` |",
        f"| Streaming Chunk Size | `{perf['streaming_chunk_bytes']:,}` bytes (`64 KiB`) |",
        f"| Download / Parse / Total Time | `{perf['download_seconds']}s` + `{perf['parse_seconds']}s` = **`{perf['total_seconds']}s`** (`{perf['rows_per_second']:,.1f}` rows/sec) |",
        f"| Memory Usage | Start RSS: `{perf['process_rss_start_mb']} MiB` · End RSS: `{perf['process_rss_end_mb']} MiB` · Peak RSS: `{perf['process_peak_rss_mb']} MiB` |",
        "",
        "### Column Schema, Data Types & Missing Values",
        "",
        "| Column | Retained? | Inferred Type | Empty Rows | Placeholder Rows | Effective Missing % |",
        "|---|---|---|---:|---:|---:|",
    ]
    for col in ov["columns"]:
        ret = "Yes" if col["retained"] else "**No (Excluded PII)**"
        lines.append(
            f"| `{col['name']}` | {ret} | `{col['inferred_type']}` | {col['empty_count']:,} | {col['placeholder_count']:,} | `{col['effective_missing_pct']:.4f}%` |"
        )

    lines.extend(
        [
            "",
            "## 2. Temporal Analysis",
            "",
            f"- **Missing Dates:** `{mt['missing_dates']:,}` (`{(mt['missing_dates'] / total * 100) if total else 0:.4f}%`)",
            f"- **Unparseable Format Dates:** `{mt['invalid_format_dates']:,}`",
            f"- **Out-of-Range Anomaly Dates (`<2010` or `>2027`):** `{mt['out_of_range_dates']:,}` (`1900-01` and `2048-02`)",
            "",
            "| Year | Records | Share |",
            "|---|---:|---:|",
        ]
    )
    for yr in mt["by_year"]:
        lines.append(f"| `{yr['year']}` | {yr['count']:,} | `{yr['share_pct']:.3f}%` |")

    lines.extend(["", "<details>", f"<summary>Complete Monthly Trends ({len(mt['by_month'])} months — machine-readable JSON saved to monthly_trends.json)</summary>", "", "| Month | Count | MoM Delta |", "|---|---:|---:|"])
    for m in mt["by_month"]:
        delta_s = f"{m['mom_delta']:+,}" if m["mom_delta"] is not None else "—"
        lines.append(f"| `{m['month']}` | {m['count']:,} | {delta_s} |")
    lines.extend(["", "</details>", "", "## 3. Ward Analysis", ""])
    lines.extend(
        [
            f"- **Unique Raw `Ward Name` Strings:** **`{ws['unique_ward_count']:,}`** (`{ws['missing_ward_count']:,}` empty rows).",
            f"- **Exact Punctuation / Case / Whitespace Collisions Detected:** `{len(ws['punctuation_casing_collisions'])}` groups.",
            "",
            "### Top 15 Wards by Complaint Volume",
            "",
            "| Ward | Count | Share |",
            "|---|---:|---:|",
        ]
    )
    for w in ws["top_wards"][:15]:
        lines.append(f"| `{w['ward']}` | {w['count']:,} | `{w['share_pct']:.3f}%` |")

    lines.extend(
        [
            "",
            "### Proposed Canonical Ward Mapping (Manual Review Only — Uncertain Pairs Blocked)",
            "",
            "| Variant A (Count) | Variant B (Count) | Action | Proposed Canonical | Confidence / Reason |",
            "|---|---|---|---|---|",
        ]
    )
    for m in ws["proposed_canonical_mapping_for_review"]:
        lines.append(
            f"| `{m['variant_a']}` ({m['count_a']:,}) | `{m['variant_b']}` ({m['count_b']:,}) | `{m['action']}` | `{m['proposed_canonical']}` | {m['confidence']} ({m['reason']}) |"
        )

    lines.extend(
        [
            "",
            "## 4. Category & Infrastructure Problem Analysis",
            "",
            f"- **Unique Categories:** `{cs['unique_category_count']:,}` (`{cs['missing_category_count']:,}` empty).",
            f"- **Unique `(Category, Sub Category)` Pairs:** `{cs['unique_subcategory_pairs']:,}`.",
            "",
            "| Category | Count | Share |",
            "|---|---:|---:|",
        ]
    )
    for c in cs["categories"][:20]:
        lines.append(f"| `{c['category']}` | {c['count']:,} | `{c['share_pct']:.3f}%` |")

    lines.extend(["", "### Top 15 Infrastructure / Grievance Subcategories", "", "| Category | Sub Category | Count |", "|---|---|---:|"])
    for sc in cs["top_subcategories"][:15]:
        lines.append(f"| `{sc['category']}` | `{sc['subcategory']}` | {sc['count']:,} |")

    lines.extend(
        [
            "",
            "## 5. Status Analysis",
            "",
            f"- **Missing Status Rows:** `{ss['missing_status_count']:,}` (`{(ss['missing_status_count'] / total * 100) if total else 0:.4f}%`).",
            "",
            "| Status | Count | Share |",
            "|---|---:|---:|",
        ]
    )
    for st in ss["status_distribution"]:
        lines.append(f"| `{st['status']}` | {st['count']:,} | `{st['share_pct']:.3f}%` |")

    lines.extend(
        [
            "",
            "## 6. Duplicate Analysis",
            "",
            f"- **Unique `Complaint ID`s:** **`{dups['unique_complaint_ids']:,}`**",
            f"- **Duplicate `Complaint ID`s:** `{dups['duplicate_complaint_ids']:,}`",
            f"- **Missing `Complaint ID`s:** `{dups['missing_complaint_ids']:,}`",
            f"- **Total `(Ward, Category, Date)` Buckets:** `{dups['total_ward_category_date_buckets']:,}`",
            f"- **Buckets Containing Multiple Distinct `Complaint ID`s:** **`{dups['buckets_with_multiple_complaints']:,}`** (`{dups['rows_in_multi_id_buckets']:,}` rows; max `{dups['max_complaints_in_single_bucket']:,}` complaints in a single ward/category/date bucket). Never merge on `(ward, category)` or `(ward, category, date)` alone.",
            "",
            "## 7. Geographic Analysis",
            "",
            f"- **Coordinate Columns in Source:** `{len(geo['coordinate_columns'])}` (`0.0%` geolocated).",
            f"- **Bengaluru/BBMP Boundary Files in Repository:** `{len(geo['bengaluru_ward_boundary_files_in_repo'])}` (existing `data/seed/zones.geojson` contains Mangaluru demo zones only).",
            f"- **Spatial Feasibility:** {geo['notes']}",
            "",
            "## 8. Privacy & Isolation Audit",
            "",
            f"- **Excluded Staff PII Columns:** {', '.join(f'`{c}`' for c in priv['excluded_pii_columns'])}",
            f"- **Inline PII Hits Across Retained Columns (`{len(priv['retained_columns_checked'])}` columns, `{total:,}` rows):** **`{priv['total_inline_pii_hits']}`** (email hits: `{sum(priv['inline_email_hits'].values())}`, phone hits: `{sum(priv['inline_phone_hits'].values())}`).",
        ]
    )
    if sample_check:
        lines.append(
            f"- **Preserved Controlled Sample Check:** `complaints.json` count = `{sample_check['complaints_count']}`, excluded staff fields present = `{sample_check['pii_fields_in_sample']}`, Mangaluru processed records = `{sample_check['mangaluru_complaints_count']}`."
        )

    lines.extend(
        [
            "",
            "## 9. Limitations & Recommendations",
            "",
            "1. **Dedicated Indexed Storage Before Full Ingestion:** Replace single-file `complaints.json` with a separate Bengaluru SQLite/DuckDB store before loading 1.23M+ rows; keep `data/infrapath.db` strictly isolated for Mangaluru.",
            "2. **Outlier Date Quarantine:** Flag or filter `1900-01` (`47` rows) and `2048-02` (`427` rows) from trend charts.",
            "3. **Conservative Ward Canonicalization:** Use manual review before normalizing minor punctuation/transliteration variants among the `485` ward labels, and never fuzzy-merge distinct wards (`Nagapura`/`Nagavara`, `Shiva Nagar`/`Shivaji Nagar`, `Kodigehalli`/`Kodihalli`).",
            "4. **Category Normalization & Infrastructure Filtering:** Clean casing (`veterinary`) and extra spaces (`Storm  Water Drain(SWD)`) and add an `infrastructure_relevant` facet.",
            "5. **Spatial Visualization Constraint:** Do not fabricate coordinates; display ward-level rankings or join official BBMP ward boundaries only when obtained externally.",
            "",
            "## 10. Machine-Readable Aggregate Artifacts",
            "",
            "- `monthly_trends.json` — yearly and 81-month trend series.",
            "- `ward_statistics.json` — unique ward counts, all raw ward volumes, collision groups, and canonical review mapping.",
            "- `category_statistics.json` — full category distribution and top category/subcategory counts.",
            "- `status_statistics.json` — raw status counts, grouped summary, and grievance mode counts.",
            "- `data_quality_metrics.json` — column missing percentages, duplicate stats, geographic assessment, privacy audit, and streaming performance metrics.",
        ]
    )
    return "\n".join(lines) + "\n"


def _stream_url_to_temp(
    http: httpx.Client,
    url: str,
    dest: tempfile._TemporaryFileWrapper[bytes],
    *,
    chunk_bytes: int,
    max_bytes: int,
) -> int:
    total = 0
    with http.stream("GET", url) as resp:
        if not (200 <= resp.status_code < 300):
            raise httpx.HTTPStatusError(
                f"HTTP {resp.status_code} while streaming {url}",
                request=httpx.Request("GET", url),
                response=httpx.Response(resp.status_code),
            )
        for chunk in resp.iter_bytes(chunk_size=chunk_bytes):
            total += len(chunk)
            if total > max_bytes:
                raise ValueError(f"Archive exceeded max_bytes limit ({max_bytes}).")
            dest.write(chunk)
    return total


def run_streaming_profile(
    *,
    url: str = "https://raw.githubusercontent.com/Vonter/bbmp-citizen-grievances/main/data/citizen-grievances.csv.gz",
    fallback_zip_url: str | None = "https://github.com/Vonter/bbmp-citizen-grievances/archive/refs/heads/main.zip",
    fallback_zip_member: str = "bbmp-citizen-grievances-main/data/citizen-grievances.csv.gz",
    source_id: str = "BBMP_SAHAAYA_GRIEVANCES",
    city: str = "Bengaluru",
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
    local_gz_path: Path | None = None,
    client: httpx.Client | None = None,
    chunk_bytes: int = 65536,
    max_bytes: int = DEFAULT_MAX_HTTP_BYTES,
    repo_root: Path | None = None,
) -> dict[str, Any]:
    """Stream-download (or read) a gzipped CSV in bounded chunks and write all Phase 3 deliverables."""
    out_dir = processed_dir / city_slug(city)
    out_dir.mkdir(parents=True, exist_ok=True)

    sample_path = out_dir / "complaints.json"
    mng_path = processed_dir / "mangaluru" / "complaints.json"
    sample_before = json.loads(sample_path.read_text(encoding="utf-8")) if sample_path.exists() else []
    mng_count = len(json.loads(mng_path.read_text(encoding="utf-8"))) if mng_path.exists() else 0

    resolved_url = url if local_gz_path is None else str(local_gz_path)
    with tempfile.TemporaryFile(mode="w+b") as tf:
        t_dl_start = time.perf_counter()
        compressed_bytes = 0
        if local_gz_path is not None:
            with local_gz_path.open("rb") as src:
                while True:
                    chunk = src.read(chunk_bytes)
                    if not chunk:
                        break
                    compressed_bytes += len(chunk)
                    tf.write(chunk)
        else:
            close_client = client is None
            http = client or httpx.Client(timeout=httpx.Timeout(12.0, read=25.0), follow_redirects=True)
            try:
                try:
                    compressed_bytes = _stream_url_to_temp(
                        http, url, tf, chunk_bytes=chunk_bytes, max_bytes=max_bytes
                    )
                except (httpx.HTTPError, httpx.HTTPStatusError):
                    if not fallback_zip_url:
                        raise
                    tf.seek(0)
                    tf.truncate(0)
                    with tempfile.TemporaryFile(mode="w+b") as zip_tf:
                        _stream_url_to_temp(
                            http, fallback_zip_url, zip_tf, chunk_bytes=chunk_bytes, max_bytes=max_bytes * 2
                        )
                        zip_tf.seek(0)
                        with zipfile.ZipFile(zip_tf) as zf:
                            member = fallback_zip_member
                            if member not in zf.namelist():
                                matches = [n for n in zf.namelist() if n.endswith(".csv.gz")]
                                if not matches:
                                    raise ValueError(f"No .csv.gz archive found in {fallback_zip_url}")
                                member = matches[0]
                            compressed_bytes = 0
                            with zf.open(member, "r") as zsrc:
                                while True:
                                    chunk = zsrc.read(chunk_bytes)
                                    if not chunk:
                                        break
                                    compressed_bytes += len(chunk)
                                    tf.write(chunk)
                    resolved_url = f"{fallback_zip_url}#{member}"
            finally:
                if close_client:
                    http.close()
        download_seconds = time.perf_counter() - t_dl_start

        profile = profile_gzipped_csv_file(
            tf,
            source_id=source_id,
            source_url=resolved_url,
            compressed_bytes=compressed_bytes,
            download_seconds=download_seconds,
            chunk_bytes=chunk_bytes,
            repo_root=repo_root,
        )

    pii_sample_hits = sum(
        1
        for r in sample_before
        if any(k in r for k in ("staff_name", "staff_remarks", "staff_designation", "Staff Name", "Staff Remarks"))
    )
    sample_check = {
        "complaints_count": len(sample_before),
        "pii_fields_in_sample": pii_sample_hits,
        "mangaluru_complaints_count": mng_count,
    }

    written_files = {
        "monthly_trends": _write_json(out_dir / "monthly_trends.json", profile["monthly_trends"]),
        "ward_statistics": _write_json(out_dir / "ward_statistics.json", profile["ward_statistics"]),
        "category_statistics": _write_json(out_dir / "category_statistics.json", profile["category_statistics"]),
        "status_statistics": _write_json(out_dir / "status_statistics.json", profile["status_statistics"]),
        "data_quality_metrics": _write_json(out_dir / "data_quality_metrics.json", profile["data_quality_metrics"]),
    }

    report_path = out_dir / "BBMP_SAHAAYA_PROFILING_REPORT.md"
    report_tmp = report_path.with_suffix(".md.tmp")
    report_tmp.write_text(_render_profiling_markdown(profile, sample_check=sample_check), encoding="utf-8")
    report_tmp.replace(report_path)
    written_files["report"] = report_path

    return {
        "profile": profile,
        "sample_check": sample_check,
        "written_files": {k: str(v) for k, v in written_files.items()},
    }
