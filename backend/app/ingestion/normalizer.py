"""Normalization, PII stripping, and conservative cross-source deduplication."""
from __future__ import annotations

import hashlib
from datetime import datetime
from typing import Any

from .validators import normalize_col, sanitize_row_dict, scrub_inline_pii

_DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
    "%d-%m-%Y",
    "%d/%m/%Y",
    "%Y/%m/%d",
    "%d-%b-%Y",
    "%d %b %Y",
)


def _lookup(norm_row: dict[str, str], *aliases: str) -> str:
    for alias in aliases:
        val = norm_row.get(normalize_col(alias), "")
        if val is not None and str(val).strip():
            return str(val).strip()
    return ""


def _norm_text(val: str | None) -> str:
    return " ".join((val or "").strip().lower().split())


def _parse_iso_date(raw: str) -> str | None:
    text = (raw or "").strip()
    if not text:
        return None
    head = text.split("T")[0] if "T" in text and len(text.split("T")[0]) == 10 else text
    for candidate in (head, text[:19], text):
        for fmt in _DATE_FORMATS:
            try:
                return datetime.strptime(candidate, fmt).date().isoformat()
            except ValueError:
                continue
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).date().isoformat()
    except ValueError:
        return text


def _parse_float(raw: str) -> float | None:
    text = (raw or "").strip()
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def _parse_int(raw: str) -> int:
    text = (raw or "").strip().replace(",", "")
    if not text:
        return 0
    try:
        return int(float(text))
    except ValueError:
        return 0


def strip_pii_from_row(row: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """Remove PII columns and scrub inline PII patterns before normalization."""
    return sanitize_row_dict(row)


def content_fingerprint(record: dict[str, Any]) -> str | None:
    """Normalized content fingerprint using category, date, and ward (never status)."""
    city = _norm_text(record.get("city"))
    category = _norm_text(record.get("category"))
    gdate = _norm_text(record.get("grievance_date"))
    ward = _norm_text(record.get("ward"))
    if not city or not category or not gdate or not ward or ward == "unknown ward":
        return None
    raw = "|".join([city, "core", category, gdate, ward])
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def complaint_dedup_key(record: dict[str, Any]) -> str:
    """Strongest deterministic key: complaint_id when present, else full content fingerprint (no status)."""
    city = _norm_text(record.get("city"))
    cid = _norm_text(record.get("complaint_id"))
    if cid:
        raw_key = f"{city}|id|{cid}"
    else:
        lat = record.get("latitude")
        lon = record.get("longitude")
        latlon = f"{round(float(lat), 4)},{round(float(lon), 4)}" if lat is not None and lon is not None else ""
        raw_key = "|".join(
            [
                city,
                "fp",
                _norm_text(record.get("category")),
                _norm_text(record.get("subcategory")),
                _norm_text(record.get("description")),
                _norm_text(record.get("location")),
                latlon,
                _norm_text(record.get("grievance_date")),
                _norm_text(record.get("ward")),
            ]
        )
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()[:24]


def aggregate_dedup_key(record: dict[str, Any]) -> str:
    """Deterministic deduplication key for a ward-level aggregate record."""
    raw_key = "|".join(
        [
            _norm_text(record.get("city")),
            _norm_text(record.get("source_id")),
            _norm_text(record.get("ward")),
            _norm_text(record.get("constituency")),
        ]
    )
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()[:24]


def normalize_complaint_rows(
    rows: list[dict[str, Any]],
    *,
    source: dict[str, Any],
) -> tuple[list[dict[str, Any]], list[str]]:
    """Normalize complaint-level rows, exclude PII, and attach provenance & fingerprints."""
    normalized: list[dict[str, Any]] = []
    excluded_pii: set[str] = set()

    for raw_row in rows:
        clean_row, pii_cols = strip_pii_from_row(raw_row)
        excluded_pii.update(pii_cols)
        norm_map = {normalize_col(str(k)): ("" if v is None else str(v).strip()) for k, v in clean_row.items()}

        complaint_id = _lookup(norm_map, "complaint id", "complaint_id", "grievance id", "grievance_id", "id")
        category = _lookup(norm_map, "category", "grievance category", "grievance_category", "complaint category", "complaint_type")
        subcategory = _lookup(norm_map, "subcategory", "sub category", "sub_category", "grievance subcategory")
        description = scrub_inline_pii(
            _lookup(norm_map, "description", "grievance description", "complaint description", "details", "issue")
        )
        location = scrub_inline_pii(
            _lookup(norm_map, "location", "landmark", "locality", "street", "area")
        )
        grievance_date = _parse_iso_date(
            _lookup(norm_map, "grievance date", "grievance_date", "complaint date", "complaint_date", "created_at", "date")
        )
        ward = _lookup(norm_map, "ward", "ward name", "ward_name", "ward no", "ward_no")
        status = _lookup(norm_map, "status", "grievance status", "grievance_status", "complaint status")
        lat = _parse_float(_lookup(norm_map, "latitude", "lat"))
        lon = _parse_float(_lookup(norm_map, "longitude", "lon", "lng"))

        if not any([complaint_id, category, ward, status]):
            continue

        rec: dict[str, Any] = {
            "city": source["city"],
            "municipality": source["municipality"],
            "source_id": source["source_id"],
            "source_ids": [source["source_id"]],
            "source_provenance": [
                {
                    "source_id": source["source_id"],
                    "complaint_id": complaint_id or None,
                    "status": status or "Unknown",
                    "grievance_date": grievance_date,
                }
            ],
            "complaint_id": complaint_id or None,
            "category": category or "Uncategorized",
            "subcategory": subcategory or None,
            "description": description or None,
            "location": location or None,
            "grievance_date": grievance_date,
            "ward": ward or "Unknown ward",
            "status": status or "Unknown",
            "latitude": lat if (lat is not None and lon is not None) else None,
            "longitude": lon if (lat is not None and lon is not None) else None,
            "pii_excluded": True,
            "ambiguous_match": False,
            "ambiguous_candidates": [],
        }
        rec["content_fingerprint"] = content_fingerprint(rec)
        rec["record_uid"] = complaint_dedup_key(rec)
        normalized.append(rec)

    return normalized, sorted(excluded_pii)


def normalize_ward_aggregate_rows(
    rows: list[dict[str, Any]],
    *,
    source: dict[str, Any],
) -> tuple[list[dict[str, Any]], list[str]]:
    """Normalize ward-level aggregate rows separately from complaint-level records."""
    normalized: list[dict[str, Any]] = []
    excluded_pii: set[str] = set()

    for raw_row in rows:
        clean_row, pii_cols = strip_pii_from_row(raw_row)
        excluded_pii.update(pii_cols)
        norm_map = {normalize_col(str(k)): ("" if v is None else str(v).strip()) for k, v in clean_row.items()}

        ward = _lookup(norm_map, "ward", "ward name", "ward_name")
        constituency = _lookup(norm_map, "constituency", "assembly constituency")
        complaint_count = _parse_int(
            _lookup(norm_map, "number of complaints", "complaint count", "complaint_count", "complaints", "count")
        )
        if not ward:
            continue

        rec = {
            "city": source["city"],
            "municipality": source["municipality"],
            "source_id": source["source_id"],
            "ward": ward,
            "constituency": constituency or None,
            "complaint_count": complaint_count,
            "granularity": "ward_aggregate",
        }
        rec["record_uid"] = aggregate_dedup_key(rec)
        normalized.append(rec)

    return normalized, sorted(excluded_pii)


def _fields_compatible(a: dict[str, Any], b: dict[str, Any]) -> bool:
    """Conservative check: return False if both records specify a discriminating field that disagrees."""
    for field in ("description", "location", "subcategory"):
        va = _norm_text(a.get(field))
        vb = _norm_text(b.get(field))
        if va and vb and va != vb:
            return False
    alat, alon = a.get("latitude"), a.get("longitude")
    blat, blon = b.get("latitude"), b.get("longitude")
    if None not in (alat, alon, blat, blon):
        if abs(float(alat) - float(blat)) > 0.0005 or abs(float(alon) - float(blon)) > 0.0005:
            return False
    return True


def _merge_complaint(target: dict[str, Any], incoming: dict[str, Any]) -> None:
    """Merge provenance, enrich missing fields, and apply newer status updates."""
    sids = list(target.get("source_ids") or ([target["source_id"]] if target.get("source_id") else []))
    for sid in incoming.get("source_ids") or ([incoming["source_id"]] if incoming.get("source_id") else []):
        if sid and sid not in sids:
            sids.append(sid)
    target["source_ids"] = sids

    prov = list(target.get("source_provenance") or [])
    for entry in incoming.get("source_provenance") or []:
        if entry not in prov:
            prov.append(entry)
    target["source_provenance"] = prov

    for opt in ("complaint_id", "subcategory", "description", "location", "latitude", "longitude"):
        if target.get(opt) is None and incoming.get(opt) is not None:
            target[opt] = incoming[opt]

    inc_date = incoming.get("grievance_date") or ""
    tgt_date = target.get("grievance_date") or ""
    inc_status = (incoming.get("status") or "").strip()
    if inc_status and inc_status != "Unknown":
        if (inc_date and inc_date >= tgt_date) or not tgt_date:
            target["status"] = inc_status
            if inc_date > tgt_date:
                target["grievance_date"] = inc_date


def deduplicate_records(
    incoming: list[dict[str, Any]],
    existing: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], int]:
    """Merge incoming normalized records conservatively with provenance & ambiguity flagging."""
    records: list[dict[str, Any]] = []
    by_uid: dict[str, dict[str, Any]] = {}
    by_id_key: dict[tuple[str, str], dict[str, Any]] = {}
    by_fp: dict[str, list[dict[str, Any]]] = {}

    def _index(rec: dict[str, Any]) -> None:
        uid = rec.get("record_uid") or complaint_dedup_key(rec)
        rec["record_uid"] = uid
        records.append(rec)
        by_uid[uid] = rec
        cid = _norm_text(rec.get("complaint_id"))
        city = _norm_text(rec.get("city"))
        if cid:
            by_id_key[(city, cid)] = rec
        fp = rec.get("content_fingerprint") or content_fingerprint(rec)
        if fp:
            rec["content_fingerprint"] = fp
            by_fp.setdefault(fp, []).append(rec)

    for rec in existing or []:
        _index(dict(rec))

    skipped = 0
    for raw_inc in incoming:
        inc = dict(raw_inc)
        uid = inc.get("record_uid") or complaint_dedup_key(inc)
        inc["record_uid"] = uid
        city = _norm_text(inc.get("city"))
        cid = _norm_text(inc.get("complaint_id"))

        # 1. Exact record_uid match (covers ward aggregates and identical complaint_id / exact fp)
        if uid in by_uid:
            if "ward" in inc and inc.get("granularity") == "ward_aggregate":
                skipped += 1
                continue
            _merge_complaint(by_uid[uid], inc)
            skipped += 1
            continue

        # 2. Strongest identifier: complaint_id match
        if cid and (city, cid) in by_id_key:
            _merge_complaint(by_id_key[(city, cid)], inc)
            skipped += 1
            continue

        # 3. Conservative content fingerprint match (handles ID-bearing <-> ID-less cross-source matches)
        fp = inc.get("content_fingerprint") or content_fingerprint(inc)
        if fp and fp in by_fp:
            compat = [c for c in by_fp[fp] if _fields_compatible(inc, c)]
            # Only match via fingerprint when at least one side lacks complaint_id
            compat_cross = [
                c for c in compat
                if not cid or not _norm_text(c.get("complaint_id"))
            ]
            if len(compat_cross) == 1:
                cand = compat_cross[0]
                same_source_both_no_id = (
                    cand.get("source_id") == inc.get("source_id")
                    and not cid
                    and not _norm_text(cand.get("complaint_id"))
                )
                if same_source_both_no_id:
                    # Within the same ID-less source, only merge if full key matched (handled in step 1);
                    # otherwise different details or distinct same-day complaints stay separate.
                    if complaint_dedup_key(cand) == uid:
                        _merge_complaint(cand, inc)
                        skipped += 1
                        continue
                else:
                    _merge_complaint(cand, inc)
                    if cid and (city, cid) not in by_id_key:
                        by_id_key[(city, cid)] = cand
                    skipped += 1
                    continue
            elif len(compat_cross) > 1:
                inc["ambiguous_match"] = True
                inc["ambiguous_candidates"] = [c["record_uid"] for c in compat_cross]
                _index(inc)
                continue

        _index(inc)

    return records, skipped
