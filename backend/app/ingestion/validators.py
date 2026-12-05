"""Pre-approval validation for municipal sources (URL, HTTP, CSV/API schema, license, PII)."""
from __future__ import annotations

import csv
import gzip
import io
import ipaddress
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from .sources import (
    OVERRIDES_JSON,
    SOURCES_CSV,
    SourceEntry,
    is_prohibited_scraping_source,
    load_all_sources,
    load_overrides,
    upsert_override,
    utc_now_iso,
)

DEFAULT_MAX_HTTP_BYTES = 50 * 1024 * 1024  # 50 MiB safety limit per downloaded resource
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+91[\-\s]?)?[6-9]\d{9}(?!\d)")

ALLOWED_SCHEMES = {"https"}
BLOCKED_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1", "169.254.169.254"}
ALLOWED_BBMP_HOSTS = {
    "data.opencity.in",
    "www.data.opencity.in",
    "newdata.opencity.in",
    "raw.githubusercontent.com",
    "github.com",
    "bbmp.gov.in",
    "site.bbmp.gov.in",
    "sahaaya2.bbmp.gov.in",
    "nammabengaluru.org.in",
    "smartoneblr.com",
    "opendata.benscl.com",
    "data.gov.in",
    "api.data.gov.in",
}

APPROVED_LICENSE_TOKENS = (
    "public domain",
    "open database license",
    "odbl",
    "creative commons",
    "cc by",
    "cc-by",
    "cc0",
    "open government",
    "public official read-only reference metadata",
)
DISALLOWED_LICENSE_TOKENS = (
    "obtain authorization",
    "not approved",
    "prohibited",
    "all rights reserved",
)

# Normalized column-name substrings/tokens considered unnecessary PII to exclude before approval/storage.
PII_EXACT_OR_SUBSTRINGS = (
    "staff name",
    "staff_name",
    "staff remarks",
    "staff_remarks",
    "staff designation",
    "staff_designation",
    "staff id",
    "staff_id",
    "employee name",
    "employee_name",
    "employee id",
    "employee_id",
    "officer name",
    "officer_name",
    "citizen name",
    "citizen_name",
    "complainant name",
    "complainant_name",
    "reporter name",
    "reporter_name",
    "mobile",
    "phone",
    "telephone",
    "email",
    "e-mail",
    "aadhaar",
    "aadhar",
    "pan_no",
    "pan number",
    "home address",
    "residential address",
)

# Canonical column aliases for validating BBMP complaint CSVs & ward-level aggregates.
COMPLAINT_REQUIRED_GROUPS: dict[str, tuple[str, ...]] = {
    "category": ("category", "grievance category", "grievance_category", "complaint category", "complaint_type"),
    "ward": ("ward", "ward name", "ward_name", "ward no", "ward_no"),
    "date": ("grievance date", "grievance_date", "complaint date", "complaint_date", "created_at", "date"),
    "status": ("status", "grievance status", "grievance_status", "complaint status"),
}
AGGREGATE_REQUIRED_GROUPS: dict[str, tuple[str, ...]] = {
    "ward": ("ward", "ward name", "ward_name"),
    "count": ("number of complaints", "complaint count", "complaint_count", "complaints", "count"),
}


def normalize_col(name: str) -> str:
    """Normalize a column header for case-insensitive matching."""
    return " ".join(name.strip().lower().replace("_", " ").replace("-", " ").split())


def detect_pii_columns(columns: list[str]) -> list[str]:
    """Identify unnecessary PII columns (such as staff name, staff remarks, phone, email)."""
    flagged: list[str] = []
    for col in columns:
        norm = normalize_col(col)
        if any(token in norm for token in PII_EXACT_OR_SUBSTRINGS):
            flagged.append(col)
    return flagged


def scrub_inline_pii(value: Any) -> Any:
    """Redact inline email addresses and 10-digit phone numbers from text values."""
    if not isinstance(value, str):
        return value
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", value)
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    return cleaned


def sanitize_row_dict(row: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """Drop PII columns and scrub inline PII patterns from remaining cell values."""
    pii_cols = set(detect_pii_columns([str(k) for k in row.keys()]))
    clean = {
        k: scrub_inline_pii(v)
        for k, v in row.items()
        if str(k) not in pii_cols
    }
    return clean, sorted(pii_cols)


def fetch_bounded(
    client: httpx.Client,
    url: str,
    *,
    max_bytes: int = DEFAULT_MAX_HTTP_BYTES,
) -> tuple[int, dict[str, str], bytes]:
    """Stream an HTTP GET response while enforcing a hard byte size ceiling."""
    with client.stream("GET", url) as resp:
        status = resp.status_code
        headers = dict(resp.headers)
        cl_raw = resp.headers.get("content-length")
        if cl_raw and cl_raw.isdigit() and int(cl_raw) > max_bytes:
            raise ValueError(f"HTTP response Content-Length ({cl_raw} bytes) exceeds limit of {max_bytes} bytes.")
        buf = bytearray()
        for chunk in resp.iter_bytes():
            buf.extend(chunk)
            if len(buf) > max_bytes:
                raise ValueError(f"HTTP response body exceeds maximum allowed size of {max_bytes} bytes.")
        return status, headers, bytes(buf)


def validate_url(url: str, *, city: str = "", allow_unlisted_host: bool = False) -> tuple[bool, str | None]:
    """Validate URL scheme, host safety (no local/private IPs), and BBMP host policy."""
    if not url or not url.strip():
        return False, "Download or API URL is missing."
    parsed = urlparse(url.strip())
    if parsed.scheme.lower() not in ALLOWED_SCHEMES:
        return False, f"URL scheme '{parsed.scheme}' is not allowed; HTTPS is required."
    host = (parsed.hostname or "").lower()
    if not host:
        return False, "URL is missing a hostname."
    if host in BLOCKED_HOSTS:
        return False, f"Blocked local/metadata host: {host}"
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            return False, f"Blocked non-public IP host: {host}"
    except ValueError:
        pass
    if city.lower() == "bengaluru" and not allow_unlisted_host:
        if host not in ALLOWED_BBMP_HOSTS and not any(host.endswith("." + h) for h in ALLOWED_BBMP_HOSTS):
            return False, f"Host '{host}' is not in the approved BBMP/Bengaluru source allowlist."
    return True, None


def validate_license(license_text: str) -> tuple[bool, dict[str, Any]]:
    """Verify dataset license/usage terms allow automated ingestion with proper attribution metadata."""
    text = (license_text or "").strip()
    lower = text.lower()
    if not text:
        return False, {"license_verified": False, "reason": "License or usage terms are missing."}
    if any(tok in lower for tok in DISALLOWED_LICENSE_TOKENS):
        return False, {
            "license_verified": False,
            "reason": f"License/usage requires prior authorization or restricts automated collection: {text}",
        }
    if not any(tok in lower for tok in APPROVED_LICENSE_TOKENS):
        return False, {
            "license_verified": False,
            "reason": f"Unrecognized or unapproved license terms: {text}",
        }
    return True, {
        "license_verified": True,
        "attribution_required": ("attribution" in lower or "by-sa" in lower or "odbl" in lower or "cc by" in lower),
        "share_alike": ("share-alike" in lower or "by-sa" in lower or "odbl" in lower),
        "license_text": text,
    }


def decode_csv_bytes(raw: bytes, url: str = "", content_type: str = "") -> str:
    """Decode raw CSV or gzipped CSV bytes into UTF-8 text."""
    is_gz = (
        url.lower().endswith(".gz")
        or "gzip" in content_type.lower()
        or raw[:2] == b"\x1f\x8b"
    )
    data = gzip.decompress(raw) if is_gz else raw
    return data.decode("utf-8-sig", errors="replace")


def validate_csv_columns(
    columns: list[str],
    *,
    record_kind: str = "complaint",
) -> tuple[bool, list[str], list[str]]:
    """Check required semantic columns and return (ok, missing_groups, pii_columns)."""
    if not columns:
        return False, ["header"], []
    norm_set = {normalize_col(c) for c in columns if c and c.strip()}
    required = AGGREGATE_REQUIRED_GROUPS if record_kind == "ward_aggregate" else COMPLAINT_REQUIRED_GROUPS
    missing: list[str] = []
    for group_name, aliases in required.items():
        if not any(normalize_col(alias) in norm_set for alias in aliases):
            missing.append(group_name)
    pii_cols = detect_pii_columns(columns)
    return len(missing) == 0, missing, pii_cols


@dataclass
class ValidationResult:
    source_id: str
    city: str
    validation_status: str
    approved: bool
    url: str
    http_status: int | None = None
    content_type: str | None = None
    license_verified: bool = False
    license_meta: dict[str, Any] = field(default_factory=dict)
    detected_columns: list[str] = field(default_factory=list)
    pii_excluded_columns: list[str] = field(default_factory=list)
    sample_row_count: int = 0
    errors: list[str] = field(default_factory=list)
    checked_at: str = field(default_factory=utc_now_iso)

    def to_dict(self) -> dict[str, Any]:
        return {
            "source_id": self.source_id,
            "city": self.city,
            "validation_status": self.validation_status,
            "approved": self.approved,
            "url": self.url,
            "http_status": self.http_status,
            "content_type": self.content_type,
            "license_verified": self.license_verified,
            "license_meta": self.license_meta,
            "detected_columns": self.detected_columns,
            "pii_excluded_columns": self.pii_excluded_columns,
            "sample_row_count": self.sample_row_count,
            "errors": self.errors,
            "checked_at": self.checked_at,
        }


def _restricted_status_for(entry: SourceEntry) -> tuple[str, str] | None:
    """Return (validation_status, reason) if a source cannot be validated for bulk collection."""
    if entry.record_kind == "auth_required":
        return (
            "auth_required",
            "Authentication, CAPTCHA, or citizen OTP/Complaint ID is required; automated complaint collection is not permitted.",
        )
    if entry.record_kind in ("portal_unavailable", "no_bulk_dataset"):
        return ("unavailable", entry.csv_status)
    if is_prohibited_scraping_source(entry):
        return (
            "blocked",
            "Portal is personal/mobile-number protected lookup only; automated bulk scraping is prohibited.",
        )
    return None


def _check_scraping_gate(entry: SourceEntry, override: dict[str, Any]) -> str | None:
    """Return a blocking reason if the source is a protected/unauthorized scraping target."""
    restricted = _restricted_status_for(entry)
    if restricted:
        return restricted[1]
    if entry.adapter_type == "scrape" and not override.get("scraping_permitted", False):
        return "Web scraping requires explicit permission in source_overrides.json."
    return None


def _parse_payload_columns(
    entry: SourceEntry,
    raw: bytes,
    url: str,
    content_type: str,
) -> tuple[list[str], int, str | None]:
    """Extract column headers and sample row count from CSV, compressed CSV, or JSON API payloads."""
    if entry.record_kind == "reference_metadata":
        from .reference import validate_reference_payload

        return validate_reference_payload(entry.source_id, raw, content_type)

    ct_lower = content_type.lower()
    if "text/html" in ct_lower and entry.adapter_type != "scrape":
        return [], 0, f"Expected structured CSV/JSON data, but received HTML response ({content_type})."

    if entry.adapter_type == "scrape":
        from .collectors import parse_html_table_rows

        html_rows = parse_html_table_rows(raw.decode("utf-8", errors="replace"))
        if not html_rows:
            return [], 0, "HTML page contained no structured table with data rows."
        return list(html_rows[0].keys()), len(html_rows), None

    if entry.adapter_type == "api" or "json" in ct_lower:
        try:
            payload = json.loads(raw.decode("utf-8-sig"))
        except Exception as exc:
            return [], 0, f"Invalid JSON payload from API: {exc}"
        records = payload.get("records") if isinstance(payload, dict) else payload
        if not isinstance(records, list) or not records or not isinstance(records[0], dict):
            return [], 0, "API JSON payload must contain a non-empty list of record objects."
        return list(records[0].keys()), len(records), None

    is_gz = url.lower().endswith(".gz") or "gzip" in ct_lower or raw[:2] == b"\x1f\x8b"
    try:
        if is_gz:
            with gzip.GzipFile(fileobj=io.BytesIO(raw)) as gz_check:
                while gz_check.read(65536):
                    pass
            with gzip.GzipFile(fileobj=io.BytesIO(raw)) as gz:
                text_stream = io.TextIOWrapper(gz, encoding="utf-8-sig", errors="replace", newline="")
                reader = csv.reader(text_stream)
                header = next(reader, None)
                if not header:
                    return [], 0, "CSV response has no header row."
                rows = [r for _, r in zip(range(50), reader) if any(cell.strip() for cell in r)]
        else:
            text = decode_csv_bytes(raw, url=url, content_type=content_type)
            reader = csv.reader(io.StringIO(text))
            header = next(reader, None)
            if not header:
                return [], 0, "CSV response has no header row."
            rows = [r for _, r in zip(range(50), reader) if any(cell.strip() for cell in r)]
    except (OSError, EOFError, gzip.BadGzipFile) as exc:
        return [], 0, f"Corrupt or invalid gzip/CSV payload: {exc}"

    if not rows:
        return [c.strip() for c in header], 0, "CSV response contains headers but zero data rows."
    return [c.strip() for c in header], len(rows), None


def validate_source(
    source_id: str,
    *,
    client: httpx.Client | None = None,
    csv_path: Path = SOURCES_CSV,
    overrides_path: Path = OVERRIDES_JSON,
    allow_unlisted_host: bool = False,
    timeout_s: float = 20.0,
    max_bytes: int = DEFAULT_MAX_HTTP_BYTES,
) -> ValidationResult:
    """Validate source authorization, URL, HTTP response, CSV/API columns, license, and PII exclusions.

    Updates source_overrides.json with the verification result. Never marks a source verified
    unless all validation checks succeed.
    """
    entries = {e.source_id: e for e in load_all_sources(csv_path)}
    if source_id not in entries:
        raise KeyError(f"Unknown municipal source: {source_id}")
    entry = entries[source_id]
    ov_doc = load_overrides(overrides_path)
    ov = ov_doc.get("overrides", {}).get(source_id, {})

    target_url = entry.data_download_url or entry.source_page_url
    errors: list[str] = []

    restricted = _restricted_status_for(entry)
    gate_error = _check_scraping_gate(entry, ov)
    if gate_error:
        restricted_status = restricted[0] if restricted else "blocked"
        res = ValidationResult(
            source_id=source_id,
            city=entry.city,
            validation_status=restricted_status,
            approved=False,
            url=target_url,
            errors=[gate_error],
        )
        upsert_override(
            source_id,
            {
                "validation_status": restricted_status,
                "approved": False,
                "reason": gate_error,
                "checked_at": res.checked_at,
                "errors": res.errors,
            },
            csv_path=csv_path,
            overrides_path=overrides_path,
            _from_validator=True,
        )
        return res

    lic_ok, lic_meta = validate_license(entry.license_or_usage)
    if not lic_ok:
        errors.append(lic_meta["reason"])

    url_ok, url_err = validate_url(target_url, city=entry.city, allow_unlisted_host=allow_unlisted_host)
    if not url_ok and url_err:
        errors.append(url_err)

    http_status: int | None = None
    content_type: str | None = None
    detected_cols: list[str] = []
    pii_cols: list[str] = []
    sample_count = 0

    if url_ok:
        close_client = client is None
        http = client or httpx.Client(timeout=timeout_s, follow_redirects=True)
        try:
            http_status, resp_headers, resp_bytes = fetch_bounded(http, target_url, max_bytes=max_bytes)
            content_type = resp_headers.get("content-type", "")
            if not (200 <= http_status < 300):
                errors.append(f"HTTP check failed with status {http_status}.")
            else:
                cols, count, parse_err = _parse_payload_columns(entry, resp_bytes, target_url, content_type)
                detected_cols = cols
                sample_count = count
                if parse_err:
                    errors.append(parse_err)
                elif entry.record_kind != "reference_metadata":
                    cols_ok, missing, pii_cols = validate_csv_columns(cols, record_kind=entry.record_kind)
                    if not cols_ok:
                        errors.append(f"Missing required schema column group(s): {', '.join(missing)}.")
        except (httpx.HTTPError, ValueError) as exc:
            errors.append(f"HTTP request failed: {exc}")
        finally:
            if close_client:
                http.close()

    schema_ok = len(errors) == 0 and lic_ok and url_ok
    is_ref = entry.record_kind == "reference_metadata"
    approved = schema_ok and not is_ref
    status = "verified" if schema_ok else "failed"
    res = ValidationResult(
        source_id=source_id,
        city=entry.city,
        validation_status=status,
        approved=approved,
        url=target_url,
        http_status=http_status,
        content_type=content_type,
        license_verified=lic_ok,
        license_meta=lic_meta,
        detected_columns=detected_cols,
        pii_excluded_columns=pii_cols,
        sample_row_count=sample_count,
        errors=errors,
    )

    reason_text = (
        "Verified official public reference metadata schema (not complaint records)."
        if (schema_ok and is_ref)
        else ("Validated URL, HTTP response, schema, license, and PII exclusions." if schema_ok else "; ".join(errors))
    )
    upsert_override(
        source_id,
        {
            "validation_status": status,
            "approved": approved,
            "reason": reason_text,
            "checked_at": res.checked_at,
            "http_status": http_status,
            "content_type": content_type,
            "license_verified": lic_ok,
            "pii_excluded_columns": pii_cols,
            "detected_columns": detected_cols,
            "record_type": entry.record_kind,
            "errors": errors,
        },
        csv_path=csv_path,
        overrides_path=overrides_path,
        _from_validator=True,
    )
    return res
