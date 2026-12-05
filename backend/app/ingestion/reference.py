"""Official read-only public reference API connectors (departments & BBMP grievance categories).

Important: These endpoints return municipal reference taxonomies only and MUST NEVER
be stored or represented as citizen grievance complaint records.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx

from .sources import (
    DEFAULT_PROCESSED_DIR,
    SOURCES_CSV,
    city_slug,
    load_all_sources,
    utc_now_iso,
)
from .validators import DEFAULT_MAX_HTTP_BYTES, fetch_bounded

ALLOWED_REFERENCE_SOURCE_IDS = (
    "BBMP_REF_DEPARTMENTS",
    "BBMP_REF_GRIEVANCE_CATEGORIES",
)


def validate_departments_payload(payload: Any) -> list[dict[str, str]]:
    """Verify the Namma Bengaluru /api/v1/departments/list schema and extract departments."""
    if not isinstance(payload, dict):
        raise ValueError("Departments reference payload must be a JSON object.")
    raw_list = payload.get("departments")
    if not isinstance(raw_list, list) or not raw_list:
        raise ValueError("Departments reference payload must contain a non-empty 'departments' list.")
    normalized: list[dict[str, str]] = []
    for idx, item in enumerate(raw_list):
        if not isinstance(item, dict):
            raise ValueError(f"Department entry at index {idx} must be an object.")
        dept_code = str(item.get("dept_code") or "").strip()
        full_name = str(item.get("full_name") or "").strip()
        if not dept_code or not full_name:
            raise ValueError(f"Department entry at index {idx} missing 'dept_code' or 'full_name'.")
        normalized.append({"dept_code": dept_code, "full_name": full_name})
    return normalized


def validate_categories_payload(payload: Any) -> dict[str, Any]:
    """Verify the Sahaaya 2.0 GrievanceCategories?department=BBMP schema and group by Cat_ID."""
    if not isinstance(payload, list) or not payload:
        raise ValueError("BBMP grievance categories payload must be a non-empty JSON list.")
    grouped: dict[int, dict[str, Any]] = {}
    for idx, item in enumerate(payload):
        if not isinstance(item, dict):
            raise ValueError(f"Category entry at index {idx} must be an object.")
        cat_id_raw = item.get("Cat_ID")
        name = str(item.get("Category_Name") or "").strip()
        if cat_id_raw is None or not name:
            raise ValueError(f"Category entry at index {idx} missing 'Cat_ID' or 'Category_Name'.")
        try:
            cat_id = int(cat_id_raw)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Category entry at index {idx} has non-integer Cat_ID: {cat_id_raw!r}") from exc

        bucket = grouped.setdefault(cat_id, {"cat_id": cat_id, "name": name, "labels": []})
        if name not in bucket["labels"]:
            bucket["labels"].append(name)
        # Prefer ASCII/English label as primary name when bilingual rows share Cat_ID
        if not bucket["name"].isascii() and name.isascii():
            bucket["name"] = name

    categories = sorted(grouped.values(), key=lambda c: c["cat_id"])
    return {
        "raw_entry_count": len(payload),
        "unique_category_count": len(categories),
        "categories": categories,
    }


def validate_reference_payload(source_id: str, raw_bytes: bytes, content_type: str = "") -> tuple[list[str], int, str | None]:
    """Validate raw HTTP bytes for one of the two allowed official reference endpoints."""
    if source_id not in ALLOWED_REFERENCE_SOURCE_IDS:
        return [], 0, f"Source {source_id} is not an allowed official reference API."
    if "text/html" in (content_type or "").lower():
        return [], 0, f"Expected JSON reference payload, received HTML ({content_type})."
    try:
        payload = json.loads(raw_bytes.decode("utf-8-sig"))
    except Exception as exc:
        return [], 0, f"Invalid JSON from reference API: {exc}"

    try:
        if source_id == "BBMP_REF_DEPARTMENTS":
            depts = validate_departments_payload(payload)
            return ["dept_code", "full_name"], len(depts), None
        parsed = validate_categories_payload(payload)
        return ["Cat_ID", "Category_Name", "Category_Name_Kan"], parsed["raw_entry_count"], None
    except ValueError as exc:
        return [], 0, str(exc)


def _reference_path(city: str, processed_dir: Path = DEFAULT_PROCESSED_DIR) -> Path:
    return processed_dir / city_slug(city) / "reference_data.json"


def _empty_reference_doc(city: str) -> dict[str, Any]:
    is_bengaluru = city.strip().lower() == "bengaluru"
    return {
        "city": city,
        "reference_only": True,
        "notice": (
            "Official public reference metadata only (civic department codes and BBMP grievance taxonomy). "
            "These items are NOT citizen complaint records."
            if is_bengaluru
            else f"No public unauthenticated reference APIs are verified for {city}."
        ),
        "departments": [],
        "categories": [],
        "raw_category_entries": 0,
        "sources": {},
        "updated_at": None,
    }


def load_reference_data(
    city: str = "Bengaluru",
    *,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
) -> dict[str, Any]:
    """Load persisted city-isolated reference metadata (never mixed into complaints)."""
    path = _reference_path(city, processed_dir)
    if not path.exists():
        return _empty_reference_doc(city)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return _empty_reference_doc(city)


def fetch_reference_data(
    city: str = "Bengaluru",
    *,
    client: httpx.Client | None = None,
    csv_path: Path = SOURCES_CSV,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
    timeout_s: float = 15.0,
    max_bytes: int = DEFAULT_MAX_HTTP_BYTES,
) -> dict[str, Any]:
    """Fetch and schema-verify only the two allowed official reference APIs, handling failures gracefully."""
    existing = load_reference_data(city, processed_dir=processed_dir)
    if city.strip().lower() != "bengaluru":
        return existing

    entry_map = {e.source_id: e for e in load_all_sources(csv_path)}
    doc = _empty_reference_doc(city)
    doc["departments"] = list(existing.get("departments") or [])
    doc["categories"] = list(existing.get("categories") or [])
    doc["raw_category_entries"] = int(existing.get("raw_category_entries") or 0)
    doc["sources"] = dict(existing.get("sources") or {})

    close_client = client is None
    http = client or httpx.Client(timeout=timeout_s, follow_redirects=True)
    now = utc_now_iso()
    try:
        for sid in ALLOWED_REFERENCE_SOURCE_IDS:
            entry = entry_map.get(sid)
            if not entry or not entry.data_download_url:
                continue
            url = entry.data_download_url
            prev_info = dict(doc["sources"].get(sid) or {})
            try:
                status, headers, raw_bytes = fetch_bounded(http, url, max_bytes=max_bytes)
                if not (200 <= status < 300):
                    raise ValueError(f"HTTP {status} from reference endpoint")
                ct = (headers.get("content-type") or "").lower()
                if "text/html" in ct:
                    raise ValueError(f"Expected JSON from reference API, received HTML ({ct}).")
                payload = json.loads(raw_bytes.decode("utf-8-sig"))
                if sid == "BBMP_REF_DEPARTMENTS":
                    depts = validate_departments_payload(payload)
                    doc["departments"] = depts
                    item_count = len(depts)
                else:
                    parsed = validate_categories_payload(payload)
                    doc["categories"] = parsed["categories"]
                    doc["raw_category_entries"] = parsed["raw_entry_count"]
                    item_count = parsed["unique_category_count"]

                doc["sources"][sid] = {
                    "source_id": sid,
                    "url": url,
                    "status": "ok",
                    "schema_verified": True,
                    "http_status": status,
                    "item_count": item_count,
                    "last_successful_collection": now,
                    "last_checked_at": now,
                    "error": None,
                }
            except Exception as exc:
                doc["sources"][sid] = {
                    "source_id": sid,
                    "url": url,
                    "status": "error",
                    "schema_verified": False,
                    "http_status": None,
                    "item_count": prev_info.get("item_count", 0),
                    "last_successful_collection": prev_info.get("last_successful_collection"),
                    "last_checked_at": now,
                    "error": str(exc),
                }
    finally:
        if close_client:
            http.close()

    doc["updated_at"] = now
    out_path = _reference_path(city, processed_dir)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(out_path)
    return doc
