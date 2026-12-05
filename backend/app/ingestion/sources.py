"""Source catalog loader for municipal_sources.csv and source_overrides.json."""
from __future__ import annotations

import csv
import json
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ..repository import ROOT

SOURCES_CSV = ROOT / "data" / "data_web" / "municipal_sources.csv"
OVERRIDES_JSON = ROOT / "data" / "data_web" / "source_overrides.json"

VALID_VALIDATION_STATUSES = (
    "unverified",
    "verified",
    "failed",
    "blocked",
    "unavailable",
    "auth_required",
)

SOURCE_CATEGORY_LABELS = {
    "official_connection": "Official Municipal Connections",
    "official_reference": "Official Reference Data",
    "external_dataset": "External / Historical Datasets",
}

DEFAULT_PROCESSED_DIR = ROOT / "data" / "processed" / "municipal"


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()


def city_slug(city: str) -> str:
    """Normalize a city display name to a filesystem-safe directory slug."""
    cleaned = "".join(ch.lower() if ch.isalnum() else "_" for ch in (city or "unknown"))
    return "_".join(part for part in cleaned.split("_") if part) or "unknown"


@dataclass(frozen=True)
class SourceEntry:
    """Immutable row loaded from data/data_web/municipal_sources.csv."""

    source_id: str
    city: str
    municipality: str
    source_name: str
    source_page_url: str
    data_download_url: str
    collection_method: str
    data_granularity: str
    fields_or_notes: str
    license_or_usage: str
    csv_status: str

    @property
    def adapter_type(self) -> str:
        """Infer collection adapter type ('csv', 'api', 'scrape', or 'portal') from metadata."""
        method = self.collection_method.lower()
        notes = self.fields_or_notes.lower()
        status = self.csv_status.lower()
        if "reference metadata" in self.data_granularity.lower() or "rest api" in method:
            return "api"
        if re.search(r"\bapi\b", method) and "no bulk" not in method:
            return "api"
        if "csv" in method:
            return "csv"
        if "scrap" in method or "scrap" in notes or "scrap" in status or "no bulk" in method or "lookup only" in method:
            return "scrape"
        if "portal" in method or "unavailable" in self.data_granularity.lower() or "authentication" in self.data_granularity.lower():
            return "portal"
        return "csv"

    @property
    def record_kind(self) -> str:
        """Classify granularity into complaint, aggregate, reference metadata, or access-gated portal kinds."""
        gran = self.data_granularity.lower()
        if "reference taxonomy" in gran or "reference metadata" in gran:
            return "reference_metadata"
        if "authentication required" in gran:
            return "auth_required"
        if "no bbmp bulk" in gran:
            return "no_bulk_dataset"
        if "unavailable" in gran:
            return "portal_unavailable"
        if "ward-level aggregate" in gran or "aggregates" in gran:
            return "ward_aggregate"
        if "lookup only" in gran:
            return "lookup_only"
        return "complaint"

    def to_dict(self) -> dict[str, Any]:
        meta = get_source_governance_meta(self)
        return {
            "source_id": self.source_id,
            "city": self.city,
            "municipality": self.municipality,
            "source_name": self.source_name,
            "source_page_url": self.source_page_url,
            "data_download_url": self.data_download_url,
            "collection_method": self.collection_method,
            "data_granularity": self.data_granularity,
            "fields_or_notes": self.fields_or_notes,
            "license_or_usage": self.license_or_usage,
            "csv_status": self.csv_status,
            "status": self.csv_status,
            "adapter_type": self.adapter_type,
            "record_kind": self.record_kind,
            **meta,
        }


OFFICIAL_MUNICIPAL_SOURCES: tuple[SourceEntry, ...] = (
    SourceEntry(
        source_id="BBMP_OFFICIAL_PORTAL",
        city="Bengaluru",
        municipality="Bruhat Bengaluru Mahanagara Palike (BBMP)",
        source_name="BBMP Official Website Portal (site.bbmp.gov.in)",
        source_page_url="https://site.bbmp.gov.in/",
        data_download_url="",
        collection_method="Official municipal portal & report downloads",
        data_granularity="Unavailable during Stage 1 inspection",
        fields_or_notes=(
            "Official BBMP portal (/, mobileapps.html, Citizenview.html, robots.txt) returned HTTP 502 "
            "connection reset and bbmp.gov.in returned HTTP 502 expired TLS certificate during Stage 1 inspection. "
            "Authorized municipal CSV/Excel/PDF export extension point prepared."
        ),
        license_or_usage="Obtain official BBMP IT authorization (dcio-it@bbmp.gov.in) before bulk report ingestion",
        csv_status="Official / Temporarily unavailable during inspection (HTTP 502 / TLS error)",
    ),
    SourceEntry(
        source_id="BBMP_SAHAAYA2_PORTAL",
        city="Bengaluru",
        municipality="BBMP IT Cell / Sahaaya 2.0 (Namma Bengaluru)",
        source_name="Sahaaya 2.0 / Namma Bengaluru Grievance System",
        source_page_url="https://nammabengaluru.org.in/",
        data_download_url="https://sahaaya2.bbmp.gov.in/",
        collection_method="Official grievance portal (staff login + CAPTCHA / citizen OTP)",
        data_granularity="Authentication required for complaint access",
        fields_or_notes=(
            "sahaaya2.bbmp.gov.in requires staff credentials + CAPTCHA; nammabengaluru.org.in complaint APIs require "
            "citizen mobile OTP, user_guid, or individual Complaint ID. Do not bypass authentication."
        ),
        license_or_usage="Obtain BBMP IT bulk export authorization (dcio-it@bbmp.gov.in, pgm-it@bbmp.gov.in)",
        csv_status="Official / Authentication required for complaint access",
    ),
    SourceEntry(
        source_id="BENSCL_COMPLAINT_LOOKUP",
        city="Bengaluru",
        municipality="Bengaluru Smart City Limited (BenSCL)",
        source_name="Bengaluru Smart City Complaint Lookup (SmartOneBLR)",
        source_page_url="https://smartoneblr.com/NicApplicationStatus.htm",
        data_download_url="",
        collection_method="Individual complaint lookup only (Complaint ID + Mobile)",
        data_granularity="Individual complaint status lookup only",
        fields_or_notes=(
            "Requests Complaint ID and Mobile Number per lookup; not a public bulk listing. "
            "Do not scrape personal/mobile-number-protected records."
        ),
        license_or_usage="Obtain authorization from BenSCL (bsclnodal@gmail.com) before integration",
        csv_status="Official / Individual lookup only",
    ),
    SourceEntry(
        source_id="BENSCL_OPEN_DATA",
        city="Bengaluru",
        municipality="Bengaluru Smart City Limited (BenSCL)",
        source_name="BenSCL Bengaluru Open Data Portal",
        source_page_url="https://opendata.benscl.com/",
        data_download_url="",
        collection_method="Official Open Data Portal (Drupal 7 / DKAN)",
        data_granularity="No BBMP bulk grievance dataset identified during inspection",
        fields_or_notes=(
            "Portal reachable (Crawl-delay: 10 in robots.txt) with civic asset datasets (parks, streetlights, BWSSB), "
            "but dataset search timed out (15-20s) and no BBMP bulk grievance dataset was identified."
        ),
        license_or_usage="Official BenSCL Open Data portal; verify per-dataset terms before use",
        csv_status="Official / No BBMP bulk grievance dataset identified",
    ),
    SourceEntry(
        source_id="BBMP_REF_DEPARTMENTS",
        city="Bengaluru",
        municipality="BBMP / Namma Bengaluru (Sahaaya 2.0)",
        source_name="Namma Bengaluru Civic Departments Reference API",
        source_page_url="https://nammabengaluru.org.in/",
        data_download_url="https://nammabengaluru.org.in/api/v1/departments/list",
        collection_method="Official REST API (Public Reference Metadata)",
        data_granularity="Reference taxonomy only (not complaint records)",
        fields_or_notes=(
            "Public unauthenticated GET endpoint returning civic department codes (BBMP, BESCOM, BWSSB, etc.). "
            "Does not expose grievance records."
        ),
        license_or_usage="Public official read-only reference metadata endpoint",
        csv_status="Official reference metadata only",
    ),
    SourceEntry(
        source_id="BBMP_REF_GRIEVANCE_CATEGORIES",
        city="Bengaluru",
        municipality="BBMP IT Cell / Sahaaya 2.0",
        source_name="Sahaaya 2.0 BBMP Grievance Categories Reference API",
        source_page_url="https://nammabengaluru.org.in/",
        data_download_url="https://sahaaya2.bbmp.gov.in/webapi/api/grievance/GrievanceCategories?department=BBMP",
        collection_method="Official REST API (Public Reference Metadata)",
        data_granularity="Reference taxonomy only (not complaint records)",
        fields_or_notes=(
            "Public unauthenticated GET endpoint returning BBMP Cat_ID and Category_Name taxonomy (English & Kannada). "
            "Does not expose grievance records."
        ),
        license_or_usage="Public official read-only reference metadata endpoint",
        csv_status="Official reference metadata only",
    ),
)

_SOURCE_GOVERNANCE_OVERRIDES: dict[str, dict[str, Any]] = {
    "BBMP_GRIEVANCES_2025": {
        "source_category": "external_dataset",
        "source_category_label": SOURCE_CATEGORY_LABELS["external_dataset"],
        "official_or_external": "External",
        "classification": "External / Historical",
        "source_owner": "OpenCity (Third-party Open Data Archive)",
        "access_type": "CSV download (Cloudflare HTTP 403 blocked)",
        "access_limitations": "HTTP 403 returned by newdata.opencity.in during validation; third-party historical dataset, not an official live BBMP feed.",
        "is_reference_only": False,
        "supports_authorized_export": False,
    },
    "BBMP_GRIEVANCES_2024": {
        "source_category": "external_dataset",
        "source_category_label": SOURCE_CATEGORY_LABELS["external_dataset"],
        "official_or_external": "External",
        "classification": "External / Historical",
        "source_owner": "OpenCity (Third-party Open Data Archive)",
        "access_type": "CSV download (Third-party archive)",
        "access_limitations": "Historical third-party archive (2024); unverified and not a live municipal connection.",
        "is_reference_only": False,
        "supports_authorized_export": False,
    },
    "BBMP_GRIEVANCES_2023": {
        "source_category": "external_dataset",
        "source_category_label": SOURCE_CATEGORY_LABELS["external_dataset"],
        "official_or_external": "External",
        "classification": "External / Historical",
        "source_owner": "OpenCity (Third-party Open Data Archive)",
        "access_type": "CSV download (Third-party archive)",
        "access_limitations": "Historical third-party archive (2023); unverified and not a live municipal connection.",
        "is_reference_only": False,
        "supports_authorized_export": False,
    },
    "BBMP_SAHAAYA_GRIEVANCES": {
        "source_category": "external_dataset",
        "source_category_label": SOURCE_CATEGORY_LABELS["external_dataset"],
        "official_or_external": "External",
        "classification": "External / Historical",
        "source_owner": "Vonter / GitHub Community Archive (sourced from BenSCL)",
        "access_type": "Compressed CSV download (.csv.gz · ODbL)",
        "access_limitations": "Third-party maintained snapshot (200-record controlled sample preserved; 1.23M total rows), not a live municipal feed. ODbL attribution/share-alike apply.",
        "is_reference_only": False,
        "supports_authorized_export": False,
    },
    "ICHANGEMYCITY_WARD_AGGREGATES": {
        "source_category": "external_dataset",
        "source_category_label": SOURCE_CATEGORY_LABELS["external_dataset"],
        "official_or_external": "External",
        "classification": "External / Aggregate",
        "source_owner": "Janaagraha / I Change My City via OpenCity",
        "access_type": "CSV download (Ward aggregates · CC BY-SA 2.0)",
        "access_limitations": "Ward-level complaint counts aggregated till 2023 only; does not contain individual complaint records.",
        "is_reference_only": False,
        "supports_authorized_export": False,
    },
    "MANGALURU_SMARTCITY_STATUS": {
        "source_category": "official_connection",
        "source_category_label": SOURCE_CATEGORY_LABELS["official_connection"],
        "official_or_external": "Official",
        "classification": "Official / Individual lookup only",
        "source_owner": "Bengaluru / Mangaluru Smart City Citizen Service",
        "access_type": "Individual lookup (Complaint ID + Mobile)",
        "access_limitations": "Requires individual Complaint ID and mobile number; automated bulk scraping prohibited without official authorization.",
        "is_reference_only": False,
        "supports_authorized_export": True,
    },
    "BBMP_OFFICIAL_PORTAL": {
        "source_category": "official_connection",
        "source_category_label": SOURCE_CATEGORY_LABELS["official_connection"],
        "official_or_external": "Official",
        "classification": "Official / Temporarily unavailable during inspection",
        "source_owner": "Bruhat Bengaluru Mahanagara Palike (BBMP)",
        "access_type": "Unavailable (HTTP 502 / TLS error)",
        "access_limitations": "site.bbmp.gov.in (/, mobileapps.html, Citizenview.html, robots.txt) returned HTTP 502 reset and bbmp.gov.in returned HTTP 502 expired TLS certificate during Stage 1 inspection. Extension point ready for authorized exports.",
        "is_reference_only": False,
        "supports_authorized_export": True,
    },
    "BBMP_SAHAAYA2_PORTAL": {
        "source_category": "official_connection",
        "source_category_label": SOURCE_CATEGORY_LABELS["official_connection"],
        "official_or_external": "Official",
        "classification": "Official / Authentication required for complaint access",
        "source_owner": "BBMP IT Cell (Sahaaya 2.0 / GBA)",
        "access_type": "Authentication required (Staff login+CAPTCHA / Citizen OTP)",
        "access_limitations": "sahaaya2.bbmp.gov.in requires staff login + CAPTCHA; nammabengaluru.org.in complaint endpoints require citizen OTP, user_guid, or Complaint ID. Bulk access requires BBMP IT authorization (dcio-it@bbmp.gov.in). Extension point ready for authorized exports.",
        "is_reference_only": False,
        "supports_authorized_export": True,
    },
    "BENSCL_COMPLAINT_LOOKUP": {
        "source_category": "official_connection",
        "source_category_label": SOURCE_CATEGORY_LABELS["official_connection"],
        "official_or_external": "Official",
        "classification": "Official / Individual lookup only",
        "source_owner": "Bengaluru Smart City Limited (BenSCL)",
        "access_type": "Individual lookup only (Complaint ID + Mobile)",
        "access_limitations": "SmartOneBLR (/NicApplicationStatus.htm) supports single-complaint status lookup only; /Gos.htm requires login/OTP/CAPTCHA. Automated bulk collection prohibited.",
        "is_reference_only": False,
        "supports_authorized_export": True,
    },
    "BENSCL_OPEN_DATA": {
        "source_category": "official_connection",
        "source_category_label": SOURCE_CATEGORY_LABELS["official_connection"],
        "official_or_external": "Official",
        "classification": "Official / No bulk BBMP grievance dataset identified",
        "source_owner": "Bengaluru Smart City Limited (BenSCL)",
        "access_type": "Official Open Data portal (DKAN · Crawl-delay 10)",
        "access_limitations": "Portal lists civic datasets (parks, streetlights, BWSSB), but search queries timed out (15-20s) and no BBMP bulk grievance dataset was identified during inspection.",
        "is_reference_only": False,
        "supports_authorized_export": True,
    },
    "BBMP_REF_DEPARTMENTS": {
        "source_category": "official_reference",
        "source_category_label": SOURCE_CATEGORY_LABELS["official_reference"],
        "official_or_external": "Official",
        "classification": "Official reference metadata only",
        "source_owner": "BBMP / Namma Bengaluru (Sahaaya 2.0)",
        "access_type": "Public official REST API (Read-only JSON)",
        "access_limitations": "Exposes civic department list metadata only (BBMP, BESCOM, BWSSB, etc.); never represents complaint records.",
        "is_reference_only": True,
        "supports_authorized_export": False,
    },
    "BBMP_REF_GRIEVANCE_CATEGORIES": {
        "source_category": "official_reference",
        "source_category_label": SOURCE_CATEGORY_LABELS["official_reference"],
        "official_or_external": "Official",
        "classification": "Official reference metadata only",
        "source_owner": "BBMP IT Cell / Sahaaya 2.0",
        "access_type": "Public official REST API (Read-only JSON)",
        "access_limitations": "Exposes BBMP grievance category taxonomy only (Cat_ID and Category_Name); never represents complaint records.",
        "is_reference_only": True,
        "supports_authorized_export": False,
    },
}


def get_source_governance_meta(entry: SourceEntry) -> dict[str, Any]:
    """Return explicit official/external classification, owner, and access-limitation metadata."""
    preset = _SOURCE_GOVERNANCE_OVERRIDES.get(entry.source_id)
    if preset:
        return dict(preset)
    if entry.record_kind == "reference_metadata":
        cat = "official_reference"
    elif entry.record_kind in ("portal_unavailable", "auth_required", "lookup_only", "no_bulk_dataset"):
        cat = "official_connection"
    else:
        cat = "external_dataset"
    is_official = cat in ("official_connection", "official_reference")
    return {
        "source_category": cat,
        "source_category_label": SOURCE_CATEGORY_LABELS[cat],
        "official_or_external": "Official" if is_official else "External",
        "classification": entry.csv_status or ("Official" if is_official else "External / Historical"),
        "source_owner": entry.municipality or "Unknown",
        "access_type": entry.collection_method,
        "access_limitations": entry.fields_or_notes or entry.license_or_usage,
        "is_reference_only": entry.record_kind == "reference_metadata",
        "supports_authorized_export": cat == "official_connection",
    }


def load_municipal_sources(csv_path: Path = SOURCES_CSV) -> list[SourceEntry]:
    """Read municipal_sources.csv while preserving every source entry and status verbatim."""
    if not csv_path.exists():
        return []
    entries: list[SourceEntry] = []
    with csv_path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            sid = (row.get("source_id") or "").strip()
            if not sid:
                continue
            entries.append(
                SourceEntry(
                    source_id=sid,
                    city=(row.get("city") or "").strip(),
                    municipality=(row.get("municipality") or "").strip(),
                    source_name=(row.get("source_name") or "").strip(),
                    source_page_url=(row.get("source_page_url") or "").strip(),
                    data_download_url=(row.get("data_download_url") or "").strip(),
                    collection_method=(row.get("collection_method") or "").strip(),
                    data_granularity=(row.get("data_granularity") or "").strip(),
                    fields_or_notes=(row.get("fields_or_notes") or "").strip(),
                    license_or_usage=(row.get("license_or_usage") or "").strip(),
                    csv_status=(row.get("status") or "").strip(),
                )
            )
    return entries


def load_all_sources(csv_path: Path = SOURCES_CSV) -> list[SourceEntry]:
    """Return CSV registry entries combined with inspected official municipal portals & reference APIs."""
    entries = load_municipal_sources(csv_path)
    seen = {e.source_id for e in entries}
    for official in OFFICIAL_MUNICIPAL_SOURCES:
        if official.source_id not in seen:
            entries.append(official)
    return entries


def load_overrides(overrides_path: Path = OVERRIDES_JSON) -> dict[str, Any]:
    """Load source_overrides.json or return an empty default structure."""
    if not overrides_path.exists():
        return {"schema_version": 1, "updated_at": None, "overrides": {}}
    data = json.loads(overrides_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        return {"schema_version": 1, "updated_at": None, "overrides": {}}
    overrides = data.get("overrides")
    if not isinstance(overrides, dict):
        overrides = {}
    return {
        "schema_version": int(data.get("schema_version") or 1),
        "updated_at": data.get("updated_at"),
        "overrides": overrides,
    }


def save_overrides(data: dict[str, Any], overrides_path: Path = OVERRIDES_JSON) -> dict[str, Any]:
    """Persist source_overrides.json atomically with deterministic formatting."""
    overrides_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schema_version": int(data.get("schema_version") or 1),
        "updated_at": utc_now_iso(),
        "overrides": data.get("overrides", {}),
    }
    tmp = overrides_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload, indent=2, sort_keys=False) + "\n", encoding="utf-8")
    tmp.replace(overrides_path)
    return payload


def is_prohibited_scraping_source(entry: SourceEntry) -> bool:
    """Return True if a source is lookup-only, auth-gated, unavailable, or prohibits automated bulk collection."""
    notes_lower = f"{entry.fields_or_notes} {entry.csv_status} {entry.collection_method}".lower()
    return (
        entry.record_kind in ("lookup_only", "auth_required", "portal_unavailable", "no_bulk_dataset")
        or "do not scrape" in notes_lower
        or "not approved for automated bulk scraping" in notes_lower
        or "do not bypass authentication" in notes_lower
    )


def default_override_for(entry: SourceEntry) -> dict[str, Any]:
    """Build the default unverified/unavailable/blocked override state for a source entry."""
    blocked = is_prohibited_scraping_source(entry)
    if entry.record_kind == "auth_required":
        default_status = "auth_required"
        default_errors = [entry.fields_or_notes or "Authentication/OTP/CAPTCHA required for complaint access."]
    elif entry.record_kind in ("portal_unavailable", "no_bulk_dataset"):
        default_status = "unavailable"
        default_errors = [entry.csv_status]
    elif blocked:
        default_status = "blocked"
        default_errors = ["Portal is not approved for automated bulk collection without explicit authorization."]
    else:
        default_status = "unverified"
        default_errors = []
    return {
        "validation_status": default_status,
        "approved": False,
        "scraping_permitted": False,
        "reason": entry.csv_status,
        "checked_at": None,
        "http_status": None,
        "content_type": None,
        "license_verified": False,
        "pii_excluded_columns": [],
        "detected_columns": [],
        "record_type": default_status if blocked else entry.record_kind,
        "errors": default_errors,
    }


def upsert_override(
    source_id: str,
    patch: dict[str, Any],
    *,
    csv_path: Path = SOURCES_CSV,
    overrides_path: Path = OVERRIDES_JSON,
    _from_validator: bool = False,
) -> dict[str, Any]:
    """Update or insert an override entry for a known source_id without mutating the CSV."""
    sources = {s.source_id: s for s in load_all_sources(csv_path)}
    if source_id not in sources:
        raise KeyError(f"Unknown municipal source: {source_id}")
    entry = sources[source_id]

    if not _from_validator:
        if patch.get("validation_status") == "verified" or patch.get("approved") is True:
            raise PermissionError("Sources cannot be marked verified or approved without successful validation.")
        if patch.get("scraping_permitted") is True and is_prohibited_scraping_source(entry):
            raise PermissionError(f"Source {source_id} is restricted/prohibited and cannot be enabled for scraping.")
        if entry.record_kind == "reference_metadata" and patch.get("scraping_permitted") is True:
            raise PermissionError(f"Reference source {source_id} does not allow scraping.")

    doc = load_overrides(overrides_path)
    current = dict(default_override_for(entry))
    current.update(doc["overrides"].get(source_id, {}))
    for k, v in patch.items():
        if v is not None:
            current[k] = v
    if current.get("validation_status") not in VALID_VALIDATION_STATUSES:
        current["validation_status"] = "unverified"
    if current.get("validation_status") != "verified":
        current["approved"] = False
    if entry.record_kind == "reference_metadata":
        # Reference APIs never ingest complaint records.
        current["approved"] = False
        current["scraping_permitted"] = False
    if is_prohibited_scraping_source(entry):
        current["scraping_permitted"] = False
        current["approved"] = False
        if entry.record_kind == "auth_required":
            current["validation_status"] = "auth_required"
        elif entry.record_kind in ("portal_unavailable", "no_bulk_dataset"):
            current["validation_status"] = "unavailable"
        else:
            current["validation_status"] = "blocked"
    doc["overrides"][source_id] = current
    save_overrides(doc, overrides_path)
    return current


def _read_city_telemetry(processed_dir: Path, city: str) -> dict[str, Any]:
    """Load per-city record counts, report dates, and reference-data counts for source telemetry."""
    cdir = processed_dir / city_slug(city)
    complaints = _load_json_safe(cdir / "complaints.json", default=[])
    aggregates = _load_json_safe(cdir / "ward_aggregates.json", default=[])
    runs = _load_json_safe(cdir / "ingestion_runs.json", default=[])
    ref_doc = _load_json_safe(cdir / "reference_data.json", default={})

    record_counts: dict[str, int] = {}
    latest_dates: dict[str, str] = {}
    for rec in complaints if isinstance(complaints, list) else []:
        sids = set(rec.get("source_ids") or [])
        if rec.get("source_id"):
            sids.add(rec["source_id"])
        gdate = rec.get("grievance_date")
        for sid in sids:
            record_counts[sid] = record_counts.get(sid, 0) + 1
            if isinstance(gdate, str) and gdate and gdate > latest_dates.get(sid, ""):
                latest_dates[sid] = gdate

    for agg in aggregates if isinstance(aggregates, list) else []:
        sid = agg.get("source_id")
        if sid:
            record_counts[sid] = record_counts.get(sid, 0) + 1

    last_collections: dict[str, str] = {}
    for run in runs if isinstance(runs, list) else []:
        sid = run.get("source_id")
        ts = run.get("fetched_at")
        if sid and isinstance(ts, str) and ts > last_collections.get(sid, ""):
            last_collections[sid] = ts

    ref_sources = ref_doc.get("sources", {}) if isinstance(ref_doc, dict) else {}
    return {
        "record_counts": record_counts,
        "latest_dates": latest_dates,
        "last_collections": last_collections,
        "ref_sources": ref_sources if isinstance(ref_sources, dict) else {},
    }


def _load_json_safe(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def list_merged_sources(
    csv_path: Path = SOURCES_CSV,
    overrides_path: Path = OVERRIDES_JSON,
    *,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
) -> list[dict[str, Any]]:
    """Return every registered CSV + official source merged with override, governance, and collection telemetry."""
    entries = load_all_sources(csv_path)
    doc = load_overrides(overrides_path)
    overrides = doc.get("overrides", {})
    telemetry_cache: dict[str, dict[str, Any]] = {}
    merged: list[dict[str, Any]] = []
    for entry in entries:
        ov = {**default_override_for(entry), **overrides.get(entry.source_id, {})}
        # Enforce immutable access rules even if an old override file lacked the flag
        if entry.record_kind == "auth_required":
            ov["validation_status"] = "auth_required"
            ov["approved"] = False
        elif entry.record_kind in ("portal_unavailable", "no_bulk_dataset"):
            ov["validation_status"] = "unavailable"
            ov["approved"] = False
        elif entry.record_kind == "reference_metadata":
            ov["approved"] = False

        cslug = city_slug(entry.city)
        if cslug not in telemetry_cache:
            telemetry_cache[cslug] = _read_city_telemetry(processed_dir, entry.city)
        tel = telemetry_cache[cslug]

        record_count = tel["record_counts"].get(entry.source_id, 0)
        latest_report_date = tel["latest_dates"].get(entry.source_id)
        last_successful_collection = tel["last_collections"].get(entry.source_id)

        if entry.record_kind == "reference_metadata":
            ref_info = tel["ref_sources"].get(entry.source_id)
            if isinstance(ref_info, dict):
                record_count = int(ref_info.get("item_count") or 0)
                if ref_info.get("last_successful_collection"):
                    last_successful_collection = ref_info["last_successful_collection"]
                if ref_info.get("status") == "ok" and ov.get("validation_status") == "unverified":
                    ov["validation_status"] = "verified"

        item = entry.to_dict()
        item.update(
            {
                "validation_status": ov.get("validation_status", "unverified"),
                "approved": bool(ov.get("approved", False)),
                "scraping_permitted": bool(ov.get("scraping_permitted", False)),
                "override_reason": ov.get("reason") or entry.csv_status,
                "checked_at": ov.get("checked_at"),
                "http_status": ov.get("http_status"),
                "content_type": ov.get("content_type"),
                "license_verified": bool(ov.get("license_verified", False)),
                "pii_excluded_columns": list(ov.get("pii_excluded_columns") or []),
                "detected_columns": list(ov.get("detected_columns") or []),
                "errors": list(ov.get("errors") or []),
                "notes": ov.get("notes", ""),
                "record_count": record_count,
                "last_successful_collection": last_successful_collection,
                "latest_report_date": latest_report_date,
            }
        )
        merged.append(item)
    return merged


def get_merged_source(
    source_id: str,
    csv_path: Path = SOURCES_CSV,
    overrides_path: Path = OVERRIDES_JSON,
    *,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
) -> dict[str, Any]:
    """Fetch a single merged source entry or raise KeyError."""
    for item in list_merged_sources(csv_path, overrides_path, processed_dir=processed_dir):
        if item["source_id"] == source_id:
            return item
    raise KeyError(f"Unknown municipal source: {source_id}")
