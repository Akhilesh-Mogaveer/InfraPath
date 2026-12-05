"""Municipal data collectors supporting CSV downloads, official APIs, and permitted web scraping."""
from __future__ import annotations

import csv
import gzip
import hashlib
import html
import io
import json
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Protocol

import httpx

from ..repository import ROOT
from .sources import city_slug, utc_now_iso
from .validators import DEFAULT_MAX_HTTP_BYTES, decode_csv_bytes, fetch_bounded, sanitize_row_dict

RAW_MUNICIPAL_DIR = ROOT / "data" / "raw" / "municipal"

AUTHORIZED_EXPORT_FORMATS = ("csv", "xlsx", "pdf")


class AuthorizedExportAdapter(Protocol):
    """Extension interface for future authorized municipal CSV/Excel/PDF report parsers."""

    export_format: str

    def extract_rows(self, raw_bytes: bytes, *, source: dict[str, Any]) -> list[dict[str, Any]]:
        """Parse an officially authorized municipal export payload into row dicts before PII sanitization."""
        ...


AUTHORIZED_EXPORT_ADAPTERS: dict[str, AuthorizedExportAdapter] = {}


def register_authorized_export_adapter(export_format: str, adapter: AuthorizedExportAdapter) -> None:
    """Register a verified parser implementation for an authorized municipal export format."""
    fmt = export_format.strip().lower()
    if fmt not in AUTHORIZED_EXPORT_FORMATS:
        raise ValueError(f"Unsupported authorized export format: {export_format}")
    AUTHORIZED_EXPORT_ADAPTERS[fmt] = adapter


def collect_authorized_export(
    source: dict[str, Any],
    raw_bytes: bytes,
    *,
    export_format: str,
) -> list[dict[str, Any]]:
    """Extension hook for ingesting authorized official municipal exports (CSV/Excel/PDF).

    Speculative PDF/Excel scraping is intentionally disabled until official municipal export
    authorization and schema sign-off are recorded in source_overrides.json.
    """
    if source.get("source_category") != "official_connection" or not source.get("approved"):
        raise PermissionError(
            f"Source {source.get('source_id')} is not an approved official municipal export feed."
        )
    fmt = export_format.strip().lower()
    if fmt not in AUTHORIZED_EXPORT_ADAPTERS:
        raise NotImplementedError(
            f"Authorized municipal '{fmt}' export adapter is not enabled yet for {source.get('source_id')}. "
            "Register an approved AuthorizedExportAdapter once official BBMP/municipality schema sign-off is obtained."
        )
    raw_rows = AUTHORIZED_EXPORT_ADAPTERS[fmt].extract_rows(raw_bytes, source=source)
    sanitized, _ = _sanitize_rows(raw_rows)
    return sanitized


@dataclass
class CollectedArtifact:
    """Raw municipal payload plus extracted rows and provenance metadata."""

    source_id: str
    city: str
    adapter_type: str
    record_kind: str
    rows: list[dict[str, Any]]
    raw_path: Path
    manifest_path: Path
    sha256: str
    fetched_at: str
    http_status: int
    pii_excluded_columns: list[str] = field(default_factory=list)
    downloaded_bytes: int = 0
    total_source_rows: int = 0


class _HtmlTableParser(HTMLParser):
    """Minimal stdlib HTML table extractor for explicitly permitted municipal web pages."""

    def __init__(self) -> None:
        super().__init__()
        self._in_tr = False
        self._in_cell = False
        self._current_cell: list[str] = []
        self._current_row: list[str] = []
        self.rows: list[list[str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "tr":
            self._in_tr = True
            self._current_row = []
        elif t in ("td", "th") and self._in_tr:
            self._in_cell = True
            self._current_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("td", "th") and self._in_cell:
            self._current_row.append("".join(self._current_cell).strip())
            self._in_cell = False
        elif t == "tr" and self._in_tr:
            if any(cell for cell in self._current_row):
                self.rows.append(self._current_row)
            self._in_tr = False

    def handle_data(self, data: str) -> None:
        if self._in_cell:
            self._current_cell.append(data)


def parse_html_table_rows(html_text: str) -> list[dict[str, Any]]:
    """Extract records from the first structured HTML table containing a header row."""
    parser = _HtmlTableParser()
    parser.feed(html_text)
    if len(parser.rows) < 2:
        return []
    headers = [h.strip() for h in parser.rows[0]]
    out: list[dict[str, Any]] = []
    for row in parser.rows[1:]:
        if len(row) != len(headers):
            continue
        out.append(dict(zip(headers, row)))
    return out


def _serialize_sanitized_csv(rows: list[dict[str, Any]], *, gzip_output: bool = False) -> bytes:
    """Serialize sanitized rows into UTF-8 CSV (or gzipped CSV) with zero PII columns."""
    buf = io.StringIO()
    if rows:
        fieldnames = list(rows[0].keys())
        writer = csv.DictWriter(buf, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        for r in rows:
            writer.writerow(r)
    raw = buf.getvalue().encode("utf-8")
    return gzip.compress(raw) if gzip_output else raw


def _serialize_sanitized_html_table(rows: list[dict[str, Any]]) -> bytes:
    """Serialize sanitized HTML table rows into a minimal HTML table without raw PII."""
    if not rows:
        return b"<table></table>\n"
    headers = list(rows[0].keys())
    parts = ["<table><thead><tr>", "".join(f"<th>{html.escape(str(h))}</th>" for h in headers), "</tr></thead><tbody>"]
    for row in rows:
        cells = "".join(f"<td>{html.escape(str(row.get(h, '') or ''))}</td>" for h in headers)
        parts.append(f"<tr>{cells}</tr>")
    parts.append("</tbody></table>\n")
    return "".join(parts).encode("utf-8")


def _sanitize_rows(rows: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[str]]:
    """Strip PII columns and scrub inline PII values across all extracted rows."""
    sanitized: list[dict[str, Any]] = []
    excluded: set[str] = set()
    for row in rows:
        clean, pii_cols = sanitize_row_dict(row)
        excluded.update(pii_cols)
        sanitized.append(clean)
    return sanitized, sorted(excluded)


def _save_raw_artifact(
    raw_dir: Path,
    source: dict[str, Any],
    sanitized_bytes: bytes,
    filename: str,
    http_status: int,
    url: str,
    row_count: int,
    pii_excluded_columns: list[str],
    downloaded_bytes: int = 0,
    total_source_rows: int | None = None,
    sample_limit: int | None = None,
) -> tuple[Path, Path, str, str]:
    """Write sanitized payload bytes and provenance manifest under data/raw/municipal/."""
    dest_dir = raw_dir / city_slug(source["city"]) / source["source_id"]
    dest_dir.mkdir(parents=True, exist_ok=True)
    raw_path = dest_dir / filename
    raw_path.write_bytes(sanitized_bytes)
    digest = hashlib.sha256(sanitized_bytes).hexdigest()
    fetched_at = utc_now_iso()
    manifest_path = dest_dir / "manifest.json"
    manifest = {
        "source_id": source["source_id"],
        "city": source["city"],
        "municipality": source["municipality"],
        "adapter_type": source["adapter_type"],
        "url": url,
        "http_status": http_status,
        "sha256": digest,
        "bytes": len(sanitized_bytes),
        "downloaded_bytes": downloaded_bytes,
        "row_count": row_count,
        "total_source_rows": total_source_rows if total_source_rows is not None else row_count,
        "sample_limit": sample_limit,
        "pii_sanitized": True,
        "pii_excluded_columns": pii_excluded_columns,
        "fetched_at": fetched_at,
        "raw_file": filename,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return raw_path, manifest_path, digest, fetched_at


def collect_source(
    source: dict[str, Any],
    *,
    client: httpx.Client | None = None,
    raw_dir: Path = RAW_MUNICIPAL_DIR,
    timeout_s: float = 30.0,
    max_bytes: int = DEFAULT_MAX_HTTP_BYTES,
    max_rows: int | None = None,
) -> CollectedArtifact:
    """Collect, PII-sanitize, and persist raw records (optionally capped to max_rows) for an approved source."""
    if source.get("record_kind") == "reference_metadata" or source.get("is_reference_only"):
        raise PermissionError(
            f"Source {source['source_id']} provides official reference metadata only and cannot be collected as complaint records."
        )
    if source.get("record_kind") in ("lookup_only", "auth_required", "portal_unavailable", "no_bulk_dataset"):
        raise PermissionError(
            f"Source {source['source_id']} ({source.get('record_kind')}) is not approved for automated bulk complaint collection."
        )
    if not source.get("approved") or source.get("validation_status") != "verified":
        raise PermissionError(
            f"Source {source['source_id']} is not approved (status={source.get('validation_status')}). Run validation first."
        )

    adapter = source.get("adapter_type", "csv")
    if adapter == "scrape" and not source.get("scraping_permitted"):
        raise PermissionError(f"Scraping is not permitted for source {source['source_id']}.")

    url = source.get("data_download_url") or source.get("source_page_url")
    if not url:
        raise ValueError(f"No download or API URL configured for {source['source_id']}.")

    close_client = client is None
    http = client or httpx.Client(timeout=timeout_s, follow_redirects=True)
    try:
        http_status, headers, raw_bytes = fetch_bounded(http, url, max_bytes=max_bytes)
        if not (200 <= http_status < 300):
            raise httpx.HTTPStatusError(
                f"Unexpected HTTP {http_status}",
                request=httpx.Request("GET", url),
                response=httpx.Response(http_status),
            )
        content_type = headers.get("content-type", "")
        downloaded_bytes = len(raw_bytes)

        if adapter == "api":
            payload = json.loads(raw_bytes.decode("utf-8-sig"))
            raw_rows = payload.get("records") if isinstance(payload, dict) else payload
            if not isinstance(raw_rows, list):
                raise ValueError("API response did not contain a list of records.")
            dict_rows = [r for r in raw_rows if isinstance(r, dict)]
            total_source_rows = len(dict_rows)
            if max_rows is not None:
                dict_rows = dict_rows[:max_rows]
            rows, pii_cols = _sanitize_rows(dict_rows)
            sanitized_bytes = json.dumps({"records": rows}, indent=2).encode("utf-8")
            filename = "payload.json"
        elif adapter == "scrape":
            raw_rows = parse_html_table_rows(raw_bytes.decode("utf-8", errors="replace"))
            total_source_rows = len(raw_rows)
            if max_rows is not None:
                raw_rows = raw_rows[:max_rows]
            rows, pii_cols = _sanitize_rows(raw_rows)
            sanitized_bytes = _serialize_sanitized_html_table(rows)
            filename = "page.html"
        else:
            is_gz = url.lower().endswith(".gz") or "gzip" in content_type.lower() or raw_bytes[:2] == b"\x1f\x8b"
            if is_gz:
                with gzip.GzipFile(fileobj=io.BytesIO(raw_bytes)) as gz:
                    text_stream = io.TextIOWrapper(gz, encoding="utf-8-sig", errors="replace", newline="")
                    reader = csv.DictReader(text_stream)
                    sampled: list[dict[str, Any]] = []
                    total_source_rows = 0
                    for r in reader:
                        total_source_rows += 1
                        if max_rows is None or len(sampled) < max_rows:
                            sampled.append(dict(r))
            else:
                text = decode_csv_bytes(raw_bytes, url=url, content_type=content_type)
                reader = csv.DictReader(io.StringIO(text))
                sampled = []
                total_source_rows = 0
                for r in reader:
                    total_source_rows += 1
                    if max_rows is None or len(sampled) < max_rows:
                        sampled.append(dict(r))
            rows, pii_cols = _sanitize_rows(sampled)
            sanitized_bytes = _serialize_sanitized_csv(rows, gzip_output=is_gz)
            filename = "dataset.csv.gz" if is_gz else "dataset.csv"

        raw_path, manifest_path, digest, fetched_at = _save_raw_artifact(
            raw_dir,
            source,
            sanitized_bytes,
            filename,
            http_status,
            url,
            len(rows),
            pii_cols,
            downloaded_bytes=downloaded_bytes,
            total_source_rows=total_source_rows,
            sample_limit=max_rows,
        )
        return CollectedArtifact(
            source_id=source["source_id"],
            city=source["city"],
            adapter_type=adapter,
            record_kind=source.get("record_kind", "complaint"),
            rows=rows,
            raw_path=raw_path,
            manifest_path=manifest_path,
            sha256=digest,
            fetched_at=fetched_at,
            http_status=http_status,
            pii_excluded_columns=pii_cols,
            downloaded_bytes=downloaded_bytes,
            total_source_rows=total_source_rows,
        )
    finally:
        if close_client:
            http.close()
