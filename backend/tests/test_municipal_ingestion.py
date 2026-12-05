"""Unit tests for municipal source registry, validation, raw/processed PII exclusion, and deduplication."""
from __future__ import annotations

import gzip
import json
import shutil
from pathlib import Path

import httpx
import pytest

from app.ingestion.collectors import collect_source
from app.ingestion.normalizer import deduplicate_records, normalize_complaint_rows
from app.ingestion.sources import (
    SOURCES_CSV,
    list_merged_sources,
    load_municipal_sources,
    load_overrides,
    upsert_override,
)
from app.ingestion.storage import (
    build_analytics,
    build_summary,
    export_records_csv,
    ingest_source,
    load_city_data,
    query_records,
)
from app.ingestion.validators import validate_license, validate_source, validate_url


def _copy_sources_csv(tmp_path: Path) -> tuple[Path, Path]:
    csv_copy = tmp_path / "municipal_sources.csv"
    shutil.copyfile(SOURCES_CSV, csv_copy)
    overrides = tmp_path / "source_overrides.json"
    return csv_copy, overrides


def test_reads_municipal_sources_preserves_statuses_and_blocks_unvalidated_approval(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)
    before = csv_copy.read_text(encoding="utf-8")

    entries = load_municipal_sources(csv_copy)
    assert len(entries) == 6
    ids = {e.source_id for e in entries}
    assert {
        "BBMP_GRIEVANCES_2025",
        "BBMP_GRIEVANCES_2024",
        "BBMP_GRIEVANCES_2023",
        "BBMP_SAHAAYA_GRIEVANCES",
        "ICHANGEMYCITY_WARD_AGGREGATES",
        "MANGALURU_SMARTCITY_STATUS",
    }.issubset(ids)

    merged = {s["source_id"]: s for s in list_merged_sources(csv_copy, overrides)}
    assert merged["BBMP_GRIEVANCES_2025"]["csv_status"] == "Dataset link identified; test download before integration"
    assert merged["BBMP_GRIEVANCES_2025"]["validation_status"] == "unverified"
    assert merged["MANGALURU_SMARTCITY_STATUS"]["validation_status"] == "blocked"
    assert merged["MANGALURU_SMARTCITY_STATUS"]["approved"] is False

    # Direct calls to upsert_override MUST NOT mark sources verified/approved without validation
    with pytest.raises(PermissionError):
        upsert_override(
            "BBMP_GRIEVANCES_2025",
            {"validation_status": "verified", "approved": True},
            csv_path=csv_copy,
            overrides_path=overrides,
        )
    with pytest.raises(PermissionError):
        upsert_override(
            "BBMP_GRIEVANCES_2025",
            {"approved": True},
            csv_path=csv_copy,
            overrides_path=overrides,
        )
    # Lookup-only / blocked portals cannot be enabled for scraping
    with pytest.raises(PermissionError):
        upsert_override(
            "MANGALURU_SMARTCITY_STATUS",
            {"scraping_permitted": True},
            csv_path=csv_copy,
            overrides_path=overrides,
        )

    # Non-approval metadata notes can still be stored without mutating CSV or marking verified
    ov = upsert_override(
        "BBMP_GRIEVANCES_2025",
        {"notes": "Awaiting validation check"},
        csv_path=csv_copy,
        overrides_path=overrides,
    )
    assert ov["approved"] is False
    assert ov["validation_status"] == "unverified"
    assert load_overrides(overrides)["overrides"]["BBMP_GRIEVANCES_2025"]["notes"] == "Awaiting validation check"
    assert csv_copy.read_text(encoding="utf-8") == before


def test_bbmp_url_and_license_validation_rules():
    ok, err = validate_url("https://newdata.opencity.in/dataset/test.csv", city="Bengaluru")
    assert ok and err is None

    ok_http, err_http = validate_url("http://newdata.opencity.in/dataset/test.csv", city="Bengaluru")
    assert not ok_http and "HTTPS" in (err_http or "")

    ok_local, _ = validate_url("https://127.0.0.1/test.csv", city="Bengaluru")
    assert not ok_local

    ok_unlisted, _ = validate_url("https://untrusted.example.org/test.csv", city="Bengaluru")
    assert not ok_unlisted

    lic_ok, lic_meta = validate_license("Open Database License (ODbL); attribution and share-alike obligations apply")
    assert lic_ok and lic_meta["attribution_required"] and lic_meta["share_alike"]

    lic_bad, _ = validate_license("Obtain authorization or an official data export/API before integration")
    assert not lic_bad


def test_validate_bbmp_csv_and_exclude_pii_before_approval(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)
    sample_csv = (
        "Complaint ID,Category,Subcategory,Grievance Date,Ward,Status,Staff Remarks,Staff Name\n"
        "BBMP-1001,Roads,Pothole,2025-02-10,Koramangala,Open,Called citizen,Ramesh K\n"
        "BBMP-1002,Drains,Blocked drain,2025-02-11,Indiranagar,Closed,Cleared silt,Suresh B\n"
    ).encode("utf-8")

    transport = httpx.MockTransport(
        lambda req: httpx.Response(200, content=sample_csv, headers={"content-type": "text/csv"})
    )
    with httpx.Client(transport=transport) as client:
        res = validate_source(
            "BBMP_GRIEVANCES_2025",
            client=client,
            csv_path=csv_copy,
            overrides_path=overrides,
        )

    assert res.approved is True
    assert res.validation_status == "verified"
    assert res.http_status == 200
    assert res.license_verified is True
    assert set(res.pii_excluded_columns) == {"Staff Remarks", "Staff Name"}

    merged = {s["source_id"]: s for s in list_merged_sources(csv_copy, overrides)}
    assert merged["BBMP_GRIEVANCES_2025"]["approved"] is True
    assert set(merged["BBMP_GRIEVANCES_2025"]["pii_excluded_columns"]) == {"Staff Remarks", "Staff Name"}


def test_validation_rejects_html_or_missing_columns_and_oversized_http(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)

    bad_transport = httpx.MockTransport(
        lambda req: httpx.Response(200, text="<html><body>Login</body></html>", headers={"content-type": "text/html"})
    )
    with httpx.Client(transport=bad_transport) as client:
        res_html = validate_source("BBMP_GRIEVANCES_2024", client=client, csv_path=csv_copy, overrides_path=overrides)
    assert res_html.approved is False
    assert res_html.validation_status == "failed"

    missing_cols_transport = httpx.MockTransport(
        lambda req: httpx.Response(200, content=b"foo,bar\n1,2\n", headers={"content-type": "text/csv"})
    )
    with httpx.Client(transport=missing_cols_transport) as client:
        res_cols = validate_source("BBMP_GRIEVANCES_2023", client=client, csv_path=csv_copy, overrides_path=overrides)
    assert res_cols.approved is False
    assert res_cols.validation_status == "failed"
    assert any("Missing required schema column group" in e for e in res_cols.errors)

    # HTTP size limit enforcement
    big_csv = ("Complaint ID,Category,Ward,Grievance Date,Status\n" + ("1,Roads,Koramangala,2025-01-01,Open\n" * 20)).encode("utf-8")
    with httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(200, content=big_csv, headers={"content-type": "text/csv"}))) as client:
        res_big = validate_source("BBMP_GRIEVANCES_2025", client=client, csv_path=csv_copy, overrides_path=overrides, max_bytes=120)
    assert res_big.approved is False
    assert any("exceeds" in e for e in res_big.errors)

    # Mangaluru portal remains blocked and unapproved
    res_mng = validate_source("MANGALURU_SMARTCITY_STATUS", csv_path=csv_copy, overrides_path=overrides)
    assert res_mng.approved is False
    assert res_mng.validation_status == "blocked"


def test_raw_and_processed_pii_exclusion_and_no_unredacted_backups(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)
    raw_dir = tmp_path / "raw"
    proc_dir = tmp_path / "processed"

    csv_2025 = (
        "Complaint ID,Category,Subcategory,Description,Grievance Date,Ward,Status,Staff Remarks,Staff Name,Mobile,Latitude,Longitude\n"
        "BBMP-1001,Roads,Pothole,Call 9876543210 or citizen@example.com near bus stop,10-02-2025,Koramangala,Open,Internal remark by officer,Officer Ramesh,9876543210,12.9352,77.6245\n"
        "BBMP-1002,Drains,Silt,Drain blocked,11/02/2025,Indiranagar,Closed,Cleared by team,Officer Suresh,9123456789,,\n"
    ).encode("utf-8")

    gz_sahaaya = gzip.compress(
        (
            "Complaint ID,Category,Sub Category,Grievance Date,Zone Name,Ward Name,Grievance Status,Staff Remarks,Staff Name,Staff Designation,Email\n"
            "21236361,Electrical,Street Light Not Working,2026-08-21 10:32:00,RRNagar,Jnanabharathi Ward,Registered,1st Assignment,Sangamesh/JE,Sangamesh/JE,sahaaya.user@example.org\n"
            "21236360,Electrical,Street Light Not Working,2026-08-21 10:25:00,South,J.P.Nagar,Registered,1st Assignment,Shreyas V/AE,Shreyas V/AE,\n"
        ).encode("utf-8")
    )

    def handler(req: httpx.Request) -> httpx.Response:
        if str(req.url).endswith(".gz"):
            return httpx.Response(200, content=gz_sahaaya, headers={"content-type": "application/gzip"})
        return httpx.Response(200, content=csv_2025, headers={"content-type": "text/csv"})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        run1 = ingest_source(
            "BBMP_GRIEVANCES_2025",
            client=client,
            csv_path=csv_copy,
            overrides_path=overrides,
            raw_dir=raw_dir,
            processed_dir=proc_dir,
        )
        run2 = ingest_source(
            "BBMP_SAHAAYA_GRIEVANCES",
            client=client,
            csv_path=csv_copy,
            overrides_path=overrides,
            raw_dir=raw_dir,
            processed_dir=proc_dir,
            max_rows=1,
        )

    assert set(run1["pii_excluded_columns"]) == {"Mobile", "Staff Name", "Staff Remarks"}
    assert set(run2["pii_excluded_columns"]) == {"Email", "Staff Designation", "Staff Name", "Staff Remarks"}
    assert run2["raw_rows"] == 1 and run2["total_source_rows"] == 2

    # Verify ZERO PII values or columns in ALL files under raw_dir AND proc_dir
    forbidden_tokens = [
        "Officer Ramesh",
        "Officer Suresh",
        "Internal remark by officer",
        "9876543210",
        "9123456789",
        "citizen@example.com",
        "sahaaya.user@example.org",
        "Sangamesh/JE",
    ]
    raw_files = [p for p in raw_dir.rglob("*") if p.is_file()]
    assert len(raw_files) == 4  # 2 sanitized raw files + 2 manifests, no unredacted backups
    for p in raw_files:
        content = gzip.decompress(p.read_bytes()).decode("utf-8") if p.suffix == ".gz" else p.read_text(encoding="utf-8")
        for token in forbidden_tokens:
            assert token not in content, f"PII leaked into raw file {p}: {token}"

    manifest = json.loads((Path(run1["raw_path"]).parent / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["pii_sanitized"] is True

    blore = load_city_data("Bengaluru", processed_dir=proc_dir)
    mng = load_city_data("Mangaluru", processed_dir=proc_dir)
    assert len(blore["complaints"]) == 3
    assert len(mng["complaints"]) == 0
    proc_text = json.dumps(blore["complaints"])
    for token in forbidden_tokens:
        assert token not in proc_text

    exported = export_records_csv("Bengaluru", processed_dir=proc_dir)
    for token in forbidden_tokens:
        assert token not in exported
    assert "Staff Name" not in exported and "Staff Remarks" not in exported and "Mobile" not in exported


def test_cross_source_deduplication_status_updates_and_ambiguity(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)
    raw_dir = tmp_path / "raw"
    proc_dir = tmp_path / "processed"

    # 1. BBMP_GRIEVANCES_2024 has BBMP-1001 (Open) and two Koramangala drain complaints on 2025-02-15
    csv_2024 = (
        "Complaint ID,Category,Subcategory,Description,Location,Grievance Date,Ward,Status\n"
        "BBMP-1001,Roads,Pothole,Deep pothole near bus bay,80ft Road,2025-02-10,Koramangala,Open\n"
        "BBMP-2001,Drains,Silt,Blocked inlet,1st Cross,2025-02-15,HSR Layout,Open\n"
        "BBMP-2002,Drains,Grate,Broken grate,4th Block,2025-02-15,HSR Layout,Open\n"
    ).encode("utf-8")

    # 2. BBMP_GRIEVANCES_2025 updates BBMP-1001 status to Closed + adds BBMP-3001
    csv_2025 = (
        "Complaint ID,Category,Subcategory,Grievance Date,Ward,Status\n"
        "BBMP-1001,Roads,Pothole,2025-02-18,Koramangala,Closed\n"
        "BBMP-3001,Streetlight,Pole,2025-02-20,Indiranagar,Open\n"
    ).encode("utf-8")

    # 3. Sahaaya (ID-less) has:
    #    - One clear cross-source match for BBMP-3001 (Indiranagar Streetlight 2025-02-20, different status)
    #    - One ambiguous match (HSR Layout Drains 2025-02-15 matches both BBMP-2001 and BBMP-2002)
    gz_sahaaya = gzip.compress(
        (
            "Grievance category,Grievance date,Ward,Grievance status\n"
            "Streetlight,2025-02-20,Indiranagar,Resolved\n"
            "Drains,2025-02-15,HSR Layout,Open\n"
        ).encode("utf-8")
    )

    def handler(req: httpx.Request) -> httpx.Response:
        u = str(req.url)
        if u.endswith(".gz"):
            return httpx.Response(200, content=gz_sahaaya, headers={"content-type": "application/gzip"})
        if "2a3f29ef" in u:
            return httpx.Response(200, content=csv_2024, headers={"content-type": "text/csv"})
        return httpx.Response(200, content=csv_2025, headers={"content-type": "text/csv"})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        ingest_source("BBMP_GRIEVANCES_2024", client=client, csv_path=csv_copy, overrides_path=overrides, raw_dir=raw_dir, processed_dir=proc_dir)
        r2 = ingest_source("BBMP_GRIEVANCES_2025", client=client, csv_path=csv_copy, overrides_path=overrides, raw_dir=raw_dir, processed_dir=proc_dir)
        r3 = ingest_source("BBMP_SAHAAYA_GRIEVANCES", client=client, csv_path=csv_copy, overrides_path=overrides, raw_dir=raw_dir, processed_dir=proc_dir)

    assert r2["duplicates_skipped"] == 1
    assert r3["duplicates_skipped"] == 1  # Streetlight matched BBMP-3001 despite differing status

    complaints = load_city_data("Bengaluru", processed_dir=proc_dir)["complaints"]
    # 3 from 2024 + 1 new (BBMP-3001) + 1 ambiguous from Sahaaya = 5 total
    assert len(complaints) == 5

    by_cid = {c["complaint_id"]: c for c in complaints if c["complaint_id"]}
    assert by_cid["BBMP-1001"]["status"] == "Closed"
    assert by_cid["BBMP-1001"]["grievance_date"] == "2025-02-18"
    assert set(by_cid["BBMP-1001"]["source_ids"]) == {"BBMP_GRIEVANCES_2024", "BBMP_GRIEVANCES_2025"}

    assert by_cid["BBMP-3001"]["status"] == "Resolved"
    assert set(by_cid["BBMP-3001"]["source_ids"]) == {"BBMP_GRIEVANCES_2025", "BBMP_SAHAAYA_GRIEVANCES"}

    ambiguous = [c for c in complaints if c.get("ambiguous_match")]
    assert len(ambiguous) == 1
    assert len(ambiguous[0]["ambiguous_candidates"]) == 2


def test_csv_formula_injection_neutralization(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)
    raw_dir = tmp_path / "raw"
    proc_dir = tmp_path / "processed"
    evil_csv = (
        "Complaint ID,Category,Subcategory,Grievance Date,Ward,Status,Latitude,Longitude\n"
        "BBMP-99,=CMD|' /C calc'!A0,+SUM(1+1),2025-02-10,@Koramangala,-Open,12.9716,-77.5946\n"
    ).encode("utf-8")

    with httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(200, content=evil_csv, headers={"content-type": "text/csv"}))) as client:
        ingest_source("BBMP_GRIEVANCES_2025", client=client, csv_path=csv_copy, overrides_path=overrides, raw_dir=raw_dir, processed_dir=proc_dir)

    exported = export_records_csv("Bengaluru", processed_dir=proc_dir)
    assert "'=CMD|" in exported
    assert "'+SUM(1+1)" in exported
    assert "'@Koramangala" in exported
    assert "'-Open" in exported
    assert "-77.5946" in exported  # numeric longitude untouched


def test_api_and_permitted_scrape_collectors_with_raw_pii_sanitization(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)
    with csv_copy.open("a", encoding="utf-8") as fh:
        fh.write(
            "\nBBMP_OFFICIAL_API,Bengaluru,BBMP,Official API,https://api.data.gov.in/bbmp,https://api.data.gov.in/resource/bbmp.json,Official JSON API,Complaint-level records,JSON feed,Open Government Data License,Verified API\n"
            "BBMP_PERMITTED_HTML,Bengaluru,BBMP,Permitted HTML table,https://bbmp.gov.in/grievances,https://bbmp.gov.in/grievances.html,Permitted web scraping,Complaint-level records,Public HTML table,Public Domain,Public table\n"
        )

    api_json = json.dumps(
        {
            "records": [
                {
                    "Complaint ID": "API-1",
                    "Category": "Water",
                    "Ward": "Malleshwaram",
                    "Grievance Date": "2025-03-01",
                    "Status": "Open",
                    "Staff Name": "Hidden Officer",
                }
            ]
        }
    ).encode("utf-8")
    html_page = (
        "<html><body><p>Private admin note: 9988776655</p>"
        "<table><tr><th>Complaint ID</th><th>Category</th><th>Ward</th><th>Grievance Date</th><th>Status</th><th>Staff Remarks</th></tr>"
        "<tr><td>HTML-1</td><td>Waste</td><td>Yelahanka</td><td>2025-03-02</td><td>Closed</td><td>Secret note</td></tr></table></body></html>"
    ).encode("utf-8")

    with pytest.raises(PermissionError):
        collect_source(
            {
                "source_id": "BBMP_PERMITTED_HTML",
                "city": "Bengaluru",
                "municipality": "BBMP",
                "adapter_type": "scrape",
                "record_kind": "complaint",
                "approved": True,
                "validation_status": "verified",
                "scraping_permitted": False,
                "data_download_url": "https://bbmp.gov.in/grievances.html",
            }
        )

    upsert_override("BBMP_PERMITTED_HTML", {"scraping_permitted": True}, csv_path=csv_copy, overrides_path=overrides)

    def handler(req: httpx.Request) -> httpx.Response:
        if "bbmp.json" in str(req.url):
            return httpx.Response(200, content=api_json, headers={"content-type": "application/json"})
        return httpx.Response(200, content=html_page, headers={"content-type": "text/html"})

    raw_dir = tmp_path / "raw"
    proc_dir = tmp_path / "processed"
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        r_api = ingest_source("BBMP_OFFICIAL_API", client=client, csv_path=csv_copy, overrides_path=overrides, raw_dir=raw_dir, processed_dir=proc_dir)
        r_html = ingest_source("BBMP_PERMITTED_HTML", client=client, csv_path=csv_copy, overrides_path=overrides, raw_dir=raw_dir, processed_dir=proc_dir)

    assert r_api["normalized_rows"] == 1
    assert r_html["total_stored"] == 2
    assert "Hidden Officer" not in Path(r_api["raw_path"]).read_text(encoding="utf-8")
    html_raw = Path(r_html["raw_path"]).read_text(encoding="utf-8")
    assert "Secret note" not in html_raw and "9988776655" not in html_raw

    rows, skipped = deduplicate_records(
        normalize_complaint_rows(
            [{"Complaint ID": "API-1", "Category": "Water", "Ward": "Malleshwaram", "Grievance Date": "2025-03-01", "Status": "Open"}],
            source={"city": "Bengaluru", "municipality": "BBMP", "source_id": "BBMP_OFFICIAL_API"},
        )[0],
        load_city_data("Bengaluru", processed_dir=proc_dir)["complaints"],
    )
    assert skipped == 1 and len(rows) == 2


def test_ward_aggregates_stored_separately_from_complaints(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)
    raw_dir = tmp_path / "raw"
    proc_dir = tmp_path / "processed"
    agg_csv = (
        "Ward name,Constituency,Number of complaints\n"
        "Shanthinagar,Shanthinagar,412\n"
        "Domlur,Shanthinagar,289\n"
    ).encode("utf-8")

    transport = httpx.MockTransport(
        lambda req: httpx.Response(200, content=agg_csv, headers={"content-type": "text/csv"})
    )
    with httpx.Client(transport=transport) as client:
        run = ingest_source(
            "ICHANGEMYCITY_WARD_AGGREGATES",
            client=client,
            csv_path=csv_copy,
            overrides_path=overrides,
            raw_dir=raw_dir,
            processed_dir=proc_dir,
        )

    assert run["record_kind"] == "ward_aggregate"
    assert run["normalized_rows"] == 2
    city_data = load_city_data("Bengaluru", processed_dir=proc_dir)
    assert len(city_data["complaints"]) == 0
    assert len(city_data["ward_aggregates"]) == 2
    analytics = build_analytics("Bengaluru", processed_dir=proc_dir)
    assert analytics["empty"] is False
    assert analytics["ward_aggregates"][0]["ward"] == "Shanthinagar"
    assert analytics["ward_aggregates"][0]["complaint_count"] == 412
    assert build_summary("Bengaluru", csv_path=csv_copy, overrides_path=overrides, processed_dir=proc_dir)["ward_aggregate_count"] == 2
    assert query_records("Bengaluru", processed_dir=proc_dir)["total"] == 0


def test_source_classification_and_restricted_official_connections(tmp_path: Path):
    csv_copy, overrides = _copy_sources_csv(tmp_path)
    proc_dir = tmp_path / "processed"
    merged = {
        s["source_id"]: s
        for s in list_merged_sources(csv_copy, overrides, processed_dir=proc_dir)
    }

    assert merged["BBMP_GRIEVANCES_2025"]["source_category"] == "external_dataset"
    assert merged["BBMP_GRIEVANCES_2025"]["official_or_external"] == "External"
    assert merged["BBMP_GRIEVANCES_2025"]["classification"] == "External / Historical"
    assert merged["BBMP_SAHAAYA_GRIEVANCES"]["classification"] == "External / Historical"
    assert merged["ICHANGEMYCITY_WARD_AGGREGATES"]["classification"] == "External / Aggregate"

    assert merged["BBMP_OFFICIAL_PORTAL"]["source_category"] == "official_connection"
    assert merged["BBMP_OFFICIAL_PORTAL"]["validation_status"] == "unavailable"
    assert merged["BBMP_OFFICIAL_PORTAL"]["approved"] is False

    assert merged["BBMP_SAHAAYA2_PORTAL"]["source_category"] == "official_connection"
    assert merged["BBMP_SAHAAYA2_PORTAL"]["validation_status"] == "auth_required"
    assert merged["BBMP_SAHAAYA2_PORTAL"]["approved"] is False

    assert merged["BENSCL_COMPLAINT_LOOKUP"]["validation_status"] == "blocked"
    assert merged["BENSCL_OPEN_DATA"]["validation_status"] == "unavailable"
    assert merged["BBMP_REF_DEPARTMENTS"]["source_category"] == "official_reference"
    assert merged["BBMP_REF_GRIEVANCE_CATEGORIES"]["source_category"] == "official_reference"

    # Official unavailable/auth-required portals never validate as verified or ingest complaints
    for sid, expected_status in (
        ("BBMP_OFFICIAL_PORTAL", "unavailable"),
        ("BBMP_SAHAAYA2_PORTAL", "auth_required"),
        ("BENSCL_COMPLAINT_LOOKUP", "blocked"),
        ("BENSCL_OPEN_DATA", "unavailable"),
    ):
        val = validate_source(sid, csv_path=csv_copy, overrides_path=overrides)
        assert val.validation_status == expected_status
        assert val.approved is False
        with pytest.raises(PermissionError):
            ingest_source(sid, csv_path=csv_copy, overrides_path=overrides, processed_dir=proc_dir)


def test_official_reference_apis_schema_graceful_failure_and_no_complaint_mix(tmp_path: Path):
    from app.ingestion.reference import fetch_reference_data, load_reference_data

    csv_copy, overrides = _copy_sources_csv(tmp_path)
    proc_dir = tmp_path / "processed"

    depts_json = {
        "code": 200,
        "status": "Success",
        "departments": [{"dept_code": "BBMP", "full_name": "BBMP"}, {"dept_code": "BWSSB", "full_name": "BWSSB"}],
    }
    cats_json = [
        {"Cat_ID": 1, "Category_Name": "Road Maintenance(Engg)", "Category_Name_Kan": None},
        {"Cat_ID": 1, "Category_Name": "ರಸ್ತೆ ನಿರ್ವಹಣೆ", "Category_Name_Kan": None},
        {"Cat_ID": 18, "Category_Name": "Solid Waste (Garbage) Related", "Category_Name_Kan": None},
    ]

    def ok_handler(req: httpx.Request) -> httpx.Response:
        if "departments/list" in str(req.url):
            return httpx.Response(200, json=depts_json)
        return httpx.Response(200, json=cats_json)

    with httpx.Client(transport=httpx.MockTransport(ok_handler)) as client:
        doc = fetch_reference_data("Bengaluru", client=client, csv_path=csv_copy, processed_dir=proc_dir)
        val_dept = validate_source("BBMP_REF_DEPARTMENTS", client=client, csv_path=csv_copy, overrides_path=overrides)

    assert len(doc["departments"]) == 2
    assert len(doc["categories"]) == 2
    assert doc["raw_category_entries"] == 3
    assert doc["sources"]["BBMP_REF_DEPARTMENTS"]["status"] == "ok"
    assert doc["sources"]["BBMP_REF_GRIEVANCE_CATEGORIES"]["status"] == "ok"
    assert val_dept.validation_status == "verified"
    # Reference APIs are NEVER approved for complaint ingestion and never populate complaints.json
    assert val_dept.approved is False
    assert load_city_data("Bengaluru", processed_dir=proc_dir)["complaints"] == []
    with pytest.raises(PermissionError):
        ingest_source("BBMP_REF_DEPARTMENTS", csv_path=csv_copy, overrides_path=overrides, processed_dir=proc_dir)

    # Graceful failure preserves previous valid snapshot while reporting per-endpoint error
    def fail_handler(req: httpx.Request) -> httpx.Response:
        if "departments/list" in str(req.url):
            return httpx.Response(502, text="Bad Gateway")
        return httpx.Response(200, json={"unexpected": "schema"})

    with httpx.Client(transport=httpx.MockTransport(fail_handler)) as client:
        err_doc = fetch_reference_data("Bengaluru", client=client, csv_path=csv_copy, processed_dir=proc_dir)

    assert err_doc["sources"]["BBMP_REF_DEPARTMENTS"]["status"] == "error"
    assert err_doc["sources"]["BBMP_REF_GRIEVANCE_CATEGORIES"]["status"] == "error"
    assert len(load_reference_data("Bengaluru", processed_dir=proc_dir)["departments"]) == 2


def test_authorized_export_extension_point_requires_approved_official_adapter():
    from app.ingestion.collectors import collect_authorized_export

    with pytest.raises(PermissionError):
        collect_authorized_export(
            {"source_id": "BBMP_SAHAAYA2_PORTAL", "source_category": "official_connection", "approved": False},
            b"dummy",
            export_format="xlsx",
        )
    with pytest.raises(NotImplementedError):
        collect_authorized_export(
            {"source_id": "BBMP_SAHAAYA2_PORTAL", "source_category": "official_connection", "approved": True},
            b"dummy",
            export_format="pdf",
        )


def test_streaming_profiler_read_only_aggregates_and_pii_audit(tmp_path: Path):
    from app.ingestion.profiler import run_streaming_profile

    proc_dir = tmp_path / "processed"
    b_dir = proc_dir / "bengaluru"
    b_dir.mkdir(parents=True, exist_ok=True)
    existing_sample = [{"record_uid": "keep-me-1", "complaint_id": "KEEP-1"}]
    (b_dir / "complaints.json").write_text(json.dumps(existing_sample), encoding="utf-8")

    csv_text = (
        "Complaint ID,Category,Sub Category,Grievance Date,Zone Name,Ward Name,Grievance Mode,Grievance Status,Staff Remarks,Staff Name,Staff Designation,Rating\n"
        "C-1,Electrical,Street Light Not Working,2025-08-01,East,J.P.Nagar,App,Closed,Called +919876543210,Ravi Officer,JE,5\n"
        "C-2,Road Maintenance(Engg),Potholes,2025-08-01,East,J.P Nagar,Web,Registered,Secret remark,Sita Officer,AE,\n"
        "C-2,Road Maintenance(Engg),Potholes,1900-01-01,East,J.P.Nagar,-Select-,,Another remark,Sita Officer,AE,\n"
        ",Electrical,Street Light Not Working,,South,Begur,Phone,Resolved,Hidden,Anil,JE,4\n"
    )
    gz_bytes = gzip.compress(csv_text.encode("utf-8"))
    transport = httpx.MockTransport(lambda req: httpx.Response(200, content=gz_bytes))
    with httpx.Client(transport=transport) as client:
        res = run_streaming_profile(
            url="https://raw.githubusercontent.com/Vonter/bbmp-citizen-grievances/main/data/citizen-grievances.csv.gz",
            processed_dir=proc_dir,
            client=client,
            chunk_bytes=64,
        )

    # Preserved sample untouched
    assert json.loads((b_dir / "complaints.json").read_text(encoding="utf-8")) == existing_sample

    monthly = json.loads((b_dir / "monthly_trends.json").read_text(encoding="utf-8"))
    wards = json.loads((b_dir / "ward_statistics.json").read_text(encoding="utf-8"))
    cats = json.loads((b_dir / "category_statistics.json").read_text(encoding="utf-8"))
    statuses = json.loads((b_dir / "status_statistics.json").read_text(encoding="utf-8"))
    dq = json.loads((b_dir / "data_quality_metrics.json").read_text(encoding="utf-8"))
    report_md = (b_dir / "BBMP_SAHAAYA_PROFILING_REPORT.md").read_text(encoding="utf-8")

    assert monthly["total_records"] == 4
    assert monthly["missing_dates"] == 1
    assert monthly["out_of_range_dates"] == 1
    assert wards["unique_ward_count"] == 3
    assert len(wards["punctuation_casing_collisions"]) == 1
    assert cats["unique_category_count"] == 2
    assert statuses["missing_status_count"] == 1
    assert dq["duplicates"]["unique_complaint_ids"] == 2
    assert dq["duplicates"]["duplicate_complaint_ids"] == 1
    assert dq["duplicates"]["missing_complaint_ids"] == 1
    assert dq["geographic"]["spatial_analysis_possible"] is False
    assert set(dq["privacy_audit"]["excluded_pii_columns"]) == {"Staff Remarks", "Staff Name", "Staff Designation"}
    assert dq["privacy_audit"]["total_inline_pii_hits"] == 0

    for artifact_text in [
        (b_dir / "monthly_trends.json").read_text(encoding="utf-8"),
        (b_dir / "ward_statistics.json").read_text(encoding="utf-8"),
        (b_dir / "data_quality_metrics.json").read_text(encoding="utf-8"),
        report_md,
    ]:
        assert "Ravi Officer" not in artifact_text
        assert "9876543210" not in artifact_text
        assert "Secret remark" not in artifact_text


def test_risk_intelligence_scoring_duplicates_missing_data_and_hotspots(tmp_path: Path):
    from app.ingestion.risk_intelligence import (
        build_risk_intelligence,
        detect_hotspots,
        detect_recurring_complaints,
    )

    proc_dir = tmp_path / "processed"
    b_dir = proc_dir / "bengaluru"
    b_dir.mkdir(parents=True, exist_ok=True)

    # Empty state refuses to fabricate recommendations
    empty_risk = build_risk_intelligence("Mangaluru", processed_dir=proc_dir)
    assert empty_risk["empty"] is True
    assert empty_risk["recommendations"] == []

    # Mix duplicate submissions (same complaint_id across sources), high-count low-criticality Khata items,
    # and severe open/reopened Storm Water Drain failures.
    sample = []
    # Duplicate submissions of same complaint ID "DUP-1" -> should collapse cleanly
    for sid in ("SRC_A", "SRC_B"):
        sample.append(
            {
                "city": "Bengaluru",
                "municipality": "BBMP",
                "source_id": sid,
                "source_ids": [sid],
                "complaint_id": "SWD-101",
                "category": "Storm  Water Drain(SWD)",
                "subcategory": "Collapsed open drain overflow",
                "description": "Drain collapsed causing flood stagnation",
                "ward": "Bellandur",
                "grievance_date": "2026-08-01",
                "status": "ReOpen",
                "latitude": None,
                "longitude": None,
            }
        )
    # Additional distinct SWD complaints in Bellandur over multiple days
    sample.extend(
        [
            {
                "city": "Bengaluru",
                "municipality": "BBMP",
                "source_id": "SRC_A",
                "source_ids": ["SRC_A"],
                "complaint_id": "SWD-102",
                "category": "Storm  Water Drain(SWD)",
                "subcategory": "Flood overflow",
                "ward": "Bellandur",
                "grievance_date": "2026-08-05",
                "status": "Registered",
            },
            {
                "city": "Bengaluru",
                "municipality": "BBMP",
                "source_id": "SRC_A",
                "source_ids": ["SRC_A"],
                "complaint_id": "SWD-103",
                "category": "Storm  Water Drain(SWD)",
                "subcategory": "Blocked SWD",
                "ward": "Bellandur",
                "grievance_date": "2026-08-10",
                "status": "In Progress",
            },
        ]
    )
    # 8 closed non-infrastructure E-Khata records in Begur (higher raw count, lower real risk)
    for i in range(8):
        sample.append(
            {
                "city": "Bengaluru",
                "municipality": "BBMP",
                "source_id": "SRC_A",
                "source_ids": ["SRC_A"],
                "complaint_id": f"KH-{i}",
                "category": "E khata / Khata services",
                "ward": "Begur",
                "grievance_date": "2026-08-01",
                "status": "Closed",
            }
        )

    (b_dir / "complaints.json").write_text(json.dumps(sample), encoding="utf-8")

    rec_det = detect_recurring_complaints(sample)
    assert rec_det["raw_input_records"] == 12
    assert rec_det["duplicate_submissions_collapsed"] == 1
    assert rec_det["deduplicated_records"] == 11

    res = build_risk_intelligence("Bengaluru", processed_dir=proc_dir)
    assert res["empty"] is False
    assert res["methodology"]["predictive_claim"] is False
    assert res["hotspot_summary"]["spatial_mode"] == "ward_level_fallback"
    assert res["hotspot_summary"]["coordinates_fabricated"] is False

    recs = res["recommendations"]
    assert len(recs) == 2
    # Must NOT rank solely by complaint count: SWD (3 distinct open/reopen) outranks E-Khata (8 closed)
    assert recs[0]["ward"] == "Bellandur"
    assert recs[0]["is_infrastructure_category"] is True
    assert recs[0]["risk_score"] > recs[1]["risk_score"]
    assert recs[0]["requires_municipal_verification"] is True
    assert round(sum(recs[0]["contributions_pct"].values()), 1) == 100.0
    assert "No GPS coordinates" in " ".join(recs[0]["missing_evidence"])
    assert recs[0]["measured_inputs"]["distinct_complaints"] == 3
    assert len(recs[0]["assumptions_used"]) >= 2

    # Valid GPS coordinates switch hotspot detection to coordinate_cluster cleanly
    geo_res = detect_hotspots(
        [
            {
                "city": "Bengaluru",
                "source_id": "SRC_A",
                "ward": "Indiranagar",
                "category": "Roads",
                "latitude": 12.9716,
                "longitude": 77.6412,
                "grievance_date": "2026-08-12",
            }
        ],
        city="Bengaluru",
        processed_dir=proc_dir,
    )
    assert geo_res["spatial_mode"] == "coordinate_cluster"
    assert geo_res["geolocated_records"] == 1
    assert geo_res["hotspots"][0]["geolocated"] is True


def test_work_package_optimizer_constraints_baselines_missing_costs_and_zero_budget(tmp_path: Path):
    from app.ingestion.work_optimizer import optimize_municipal_work_package, save_repair_estimate

    proc_dir = tmp_path / "processed"
    # Synthetic recommendations with known verified cost/crew vs missing cost
    recs = [
        {
            "recommendation_id": "R-BIG-HIGH-RISK",
            "ward": "Bellandur",
            "category": "Storm  Water Drain(SWD)",
            "top_subcategory": "Collapsed SWD",
            "is_infrastructure_category": True,
            "pof": 4.2,
            "cof": 4.5,
            "risk_score": 18.9,
            "risk_tier": "Critical",
            "effective_risk_tier": "Critical",
            "confidence_score": 0.65,
            "confidence_level": "Moderate",
            "measured_inputs": {"distinct_complaints": 4},
            "source_provenance": {"source_ids": ["SRC_A"], "earliest_date": "2026-08-05"},
            "why_prioritized": "High SWD risk",
        },
        {
            "recommendation_id": "R-MED-1",
            "ward": "Horamavu",
            "category": "Electrical",
            "top_subcategory": "Street Light",
            "is_infrastructure_category": True,
            "pof": 3.5,
            "cof": 3.2,
            "risk_score": 11.2,
            "risk_tier": "High",
            "effective_risk_tier": "High",
            "confidence_score": 0.55,
            "confidence_level": "Moderate",
            "measured_inputs": {"distinct_complaints": 3},
            "source_provenance": {"source_ids": ["SRC_A"], "earliest_date": "2026-08-10"},
            "why_prioritized": "Feeder outage",
        },
        {
            "recommendation_id": "R-MED-2",
            "ward": "Begur",
            "category": "Road Maintenance(Engg)",
            "top_subcategory": "Potholes",
            "is_infrastructure_category": True,
            "pof": 3.6,
            "cof": 3.0,
            "risk_score": 10.8,
            "risk_tier": "Moderate",
            "effective_risk_tier": "Moderate",
            "confidence_score": 0.50,
            "confidence_level": "Moderate",
            "measured_inputs": {"distinct_complaints": 2},
            "source_provenance": {"source_ids": ["SRC_A"], "earliest_date": "2026-08-12"},
            "why_prioritized": "Arterial potholes",
        },
    ]

    # Case 1: Strict verified-only without saved estimates -> excludes all with explicit reason
    strict_res = optimize_municipal_work_package(
        city="Bengaluru",
        budget_inr=100_000,
        crews=2,
        working_days=5,
        require_verified_costs=True,
        candidates_override=recs,
        processed_dir=proc_dir,
    )
    assert strict_res["candidate_stats"]["missing_estimate_candidates"] == 3
    assert strict_res["comparison"]["optimized"]["selected_repairs"] == 0
    assert all(m["cost_status"] == "requires_municipal_estimate" for m in strict_res["missing_estimate_items"])

    # Enter verified estimates where Optimal ILP selects R-MED-1 + R-MED-2 (total cost 100k, red ~15.4)
    # beating Highest-Risk-First which wastes budget on single R-BIG (cost 100k, red ~12.24)!
    save_repair_estimate("R-BIG-HIGH-RISK", city="Bengaluru", estimated_cost_inr=100_000, estimated_crew_days=4.0, processed_dir=proc_dir)
    save_repair_estimate("R-MED-1", city="Bengaluru", estimated_cost_inr=50_000, estimated_crew_days=3.0, processed_dir=proc_dir)
    save_repair_estimate("R-MED-2", city="Bengaluru", estimated_cost_inr=50_000, estimated_crew_days=3.0, processed_dir=proc_dir)

    opt_res = optimize_municipal_work_package(
        city="Bengaluru",
        budget_inr=100_000,
        crews=2,
        working_days=5,  # 10 crew-days
        require_verified_costs=True,
        candidates_override=recs,
        processed_dir=proc_dir,
    )
    comp = opt_res["comparison"]
    assert comp["optimized"]["selected_repairs"] == 2
    assert set(comp["optimized"]["selected_ids"]) == {"R-MED-1", "R-MED-2"}
    assert comp["highest_risk_first"]["selected_ids"] == ["R-BIG-HIGH-RISK"]
    assert comp["first_come_first_served"]["selected_ids"] == ["R-BIG-HIGH-RISK"]
    assert comp["optimized"]["expected_risk_reduction"] > comp["highest_risk_first"]["expected_risk_reduction"]
    assert comp["optimized"]["remaining_budget"] == 0
    assert comp["optimized"]["crew_utilization_pct"] == 60.0
    assert opt_res["unselected_high_risk"][0]["problem_id"] == "R-BIG-HIGH-RISK"
    assert opt_res["requires_municipal_approval"] is True

    # Tight crew constraint (3 crew-days max -> only 1 medium item fits)
    crew_res = optimize_municipal_work_package(
        city="Bengaluru",
        budget_inr=200_000,
        crews=1,
        working_days=3,
        require_verified_costs=True,
        candidates_override=recs,
        processed_dir=proc_dir,
    )
    assert crew_res["comparison"]["optimized"]["selected_repairs"] == 1
    assert crew_res["comparison"]["optimized"]["crew_days_used"] <= 3.0

    # Zero budget -> 0 selected with clean note
    zero_res = optimize_municipal_work_package(
        city="Bengaluru",
        budget_inr=0,
        crews=2,
        working_days=5,
        require_verified_costs=True,
        candidates_override=recs,
        processed_dir=proc_dir,
    )
    assert zero_res["comparison"]["optimized"]["selected_repairs"] == 0
    assert zero_res["infeasibility_notes"]

    # Infeasible low budget (10k < min cost 50k) -> 0 selected with infeasibility note
    inf_res = optimize_municipal_work_package(
        city="Bengaluru",
        budget_inr=10_000,
        crews=2,
        working_days=5,
        require_verified_costs=True,
        candidates_override=recs,
        processed_dir=proc_dir,
    )
    assert inf_res["comparison"]["optimized"]["selected_repairs"] == 0
    assert any("Infeasible constraint set" in n for n in inf_res["infeasibility_notes"])
