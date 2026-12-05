"""API tests for Municipal Data Intelligence endpoints, overrides, empty states, and Mangaluru isolation."""
from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def municipal_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    import app.ingestion.sources as sources_mod
    import app.ingestion.storage as storage_mod
    import app.main as main_mod
    from app.ingestion.sources import SOURCES_CSV

    csv_copy = tmp_path / "municipal_sources.csv"
    csv_copy.write_text(SOURCES_CSV.read_text(encoding="utf-8"), encoding="utf-8")
    overrides = tmp_path / "source_overrides.json"
    raw_dir = tmp_path / "raw"
    proc_dir = tmp_path / "processed"

    monkeypatch.setattr(
        main_mod,
        "municipal_list_sources",
        lambda: sources_mod.list_merged_sources(csv_copy, overrides, processed_dir=proc_dir),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_load_reference_data",
        lambda city="Bengaluru": __import__("app.ingestion.reference", fromlist=["load_reference_data"]).load_reference_data(
            city=city, processed_dir=proc_dir
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_fetch_reference_data",
        lambda city="Bengaluru": __import__("app.ingestion.reference", fromlist=["load_reference_data"]).load_reference_data(
            city=city, processed_dir=proc_dir
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_summary",
        lambda city="Bengaluru": storage_mod.build_summary(
            city=city, csv_path=csv_copy, overrides_path=overrides, processed_dir=proc_dir
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_analytics",
        lambda city="Bengaluru", **kw: storage_mod.build_analytics(
            city=city, processed_dir=proc_dir, **kw
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_profiling_analytics",
        lambda city="Bengaluru", **kw: storage_mod.build_profiling_analytics(
            city=city, processed_dir=proc_dir, **kw
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_export_profiling_artifact",
        lambda city="Bengaluru", artifact="monthly_trends", fmt="json": storage_mod.export_profiling_artifact(
            city=city, artifact=artifact, fmt=fmt, processed_dir=proc_dir
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_risk_intelligence",
        lambda city="Bengaluru", **kw: __import__("app.ingestion.risk_intelligence", fromlist=["build_risk_intelligence"]).build_risk_intelligence(
            city=city, csv_path=csv_copy, processed_dir=proc_dir, **kw
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_save_risk_review",
        lambda rec_id, **kw: __import__("app.ingestion.risk_intelligence", fromlist=["save_risk_review"]).save_risk_review(
            rec_id, processed_dir=proc_dir, **kw
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_optimize_work_package",
        lambda **kw: __import__("app.ingestion.work_optimizer", fromlist=["optimize_municipal_work_package"]).optimize_municipal_work_package(
            csv_path=csv_copy, processed_dir=proc_dir, **kw
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_save_repair_estimate",
        lambda pid, **kw: __import__("app.ingestion.work_optimizer", fromlist=["save_repair_estimate"]).save_repair_estimate(
            pid, processed_dir=proc_dir, **kw
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_query_records",
        lambda city="Bengaluru", **kw: storage_mod.query_records(
            city=city, processed_dir=proc_dir, **kw
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_export_csv",
        lambda city="Bengaluru", **kw: storage_mod.export_records_csv(
            city=city, processed_dir=proc_dir, **kw
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_validate_source",
        lambda sid: storage_mod.validate_source(sid, csv_path=csv_copy, overrides_path=overrides),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_ingest_source",
        lambda sid, validate_first=True: storage_mod.ingest_source(
            sid,
            validate_first=validate_first,
            csv_path=csv_copy,
            overrides_path=overrides,
            raw_dir=raw_dir,
            processed_dir=proc_dir,
        ),
    )
    monkeypatch.setattr(
        main_mod,
        "municipal_upsert_override",
        lambda sid, patch: sources_mod.upsert_override(
            sid, patch, csv_path=csv_copy, overrides_path=overrides
        ),
    )

    with TestClient(main_mod.app) as client:
        yield client, proc_dir


def test_municipal_empty_states_and_sources(municipal_client):
    client, _ = municipal_client

    sources = client.get("/api/municipal/sources").json()
    assert sources["total"] == 12
    assert sources["groups"] == {
        "official_connection": 5,
        "official_reference": 2,
        "external_dataset": 5,
    }
    by_id = {s["source_id"]: s for s in sources["items"]}
    assert by_id["MANGALURU_SMARTCITY_STATUS"]["validation_status"] == "blocked"
    assert by_id["MANGALURU_SMARTCITY_STATUS"]["source_category"] == "official_connection"
    assert by_id["BBMP_GRIEVANCES_2025"]["validation_status"] == "unverified"
    assert by_id["BBMP_GRIEVANCES_2025"]["source_category"] == "external_dataset"
    assert by_id["BBMP_OFFICIAL_PORTAL"]["validation_status"] == "unavailable"
    assert by_id["BBMP_SAHAAYA2_PORTAL"]["validation_status"] == "auth_required"
    assert by_id["BBMP_REF_DEPARTMENTS"]["source_category"] == "official_reference"

    ref_empty = client.get("/api/municipal/reference-data?city=Bengaluru").json()
    assert ref_empty["reference_only"] is True
    assert ref_empty["departments"] == []
    assert ref_empty["categories"] == []

    summary = client.get("/api/municipal/summary?city=Bengaluru").json()
    assert summary["empty"] is True
    assert summary["total_records"] == 0
    assert summary["has_geo"] is False
    assert "No validated municipal records" in summary["empty_reason"]

    # Reference sources & unavailable official connections cannot be ingested into complaints
    assert client.post("/api/municipal/sources/BBMP_REF_DEPARTMENTS/ingest").status_code == 403
    assert client.post("/api/municipal/sources/BBMP_OFFICIAL_PORTAL/ingest").status_code == 403
    assert client.post("/api/municipal/sources/BBMP_SAHAAYA2_PORTAL/validate").json()["validation_status"] == "auth_required"

    analytics = client.get("/api/municipal/analytics?city=Bengaluru").json()
    assert analytics["empty"] is True
    assert analytics["by_category"] == []
    assert analytics["by_ward"] == []
    assert analytics["has_geo"] is False

    records = client.get("/api/municipal/records?city=Bengaluru").json()
    assert records["empty"] is True
    assert records["total"] == 0
    assert records["items"] == []

    csv_resp = client.get("/api/municipal/export.csv?city=Bengaluru")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    assert csv_resp.text.strip().startswith("record_uid,city,municipality")


def test_override_api_and_blocked_source_enforcement(municipal_client):
    client, _ = municipal_client

    # Updating notes works and keeps source unverified/unapproved
    r_ok = client.put(
        "/api/municipal/sources/BBMP_GRIEVANCES_2025/override",
        json={"notes": "Reviewed license text", "validation_status": "verified", "approved": True},
    )
    assert r_ok.status_code == 200
    ov = r_ok.json()["override"]
    assert ov["notes"] == "Reviewed license text"
    assert ov["validation_status"] == "unverified"
    assert ov["approved"] is False

    # Enabling scraping on blocked lookup-only Mangaluru portal returns 403
    r_scrape_block = client.put(
        "/api/municipal/sources/MANGALURU_SMARTCITY_STATUS/override",
        json={"scraping_permitted": True},
    )
    assert r_scrape_block.status_code == 403

    r_ingest = client.post("/api/municipal/sources/MANGALURU_SMARTCITY_STATUS/ingest")
    assert r_ingest.status_code == 403

    r_val = client.post("/api/municipal/sources/MANGALURU_SMARTCITY_STATUS/validate")
    assert r_val.status_code == 200
    assert r_val.json()["validation_status"] == "blocked"
    assert r_val.json()["approved"] is False

    # Unknown source returns 404
    assert client.put("/api/municipal/sources/DOES_NOT_EXIST/override", json={"notes": "x"}).status_code == 404

    # Existing Mangaluru endpoints remain intact
    mng_summary = client.get("/api/summary")
    assert mng_summary.status_code == 200
    assert mng_summary.json()["assets_total"] > 0


def test_municipal_profiling_api_filters_empty_and_downloads(municipal_client):
    import gzip
    import httpx
    from app.ingestion.profiler import run_streaming_profile

    client, proc_dir = municipal_client

    # Empty state before profiling files exist
    empty_prof = client.get("/api/municipal/profiling?city=Bengaluru").json()
    assert empty_prof["empty"] is True
    assert client.get("/api/municipal/profiling/export?city=Bengaluru&artifact=monthly_trends&format=csv").status_code == 404

    csv_text = (
        "Complaint ID,Category,Sub Category,Grievance Date,Zone Name,Ward Name,Grievance Mode,Grievance Status,Staff Remarks,Staff Name,Staff Designation,Rating\n"
        "P-1,Electrical,Street Light Not Working,2024-06-10,East,=SUM(1+1),App,Closed,Private,StaffA,JE,\n"
        "P-2,Road Maintenance(Engg),Potholes,2025-07-15,South,Begur,Web,Registered,Private,StaffB,AE,5\n"
        "P-3,Electrical,Street Light Not Working,1900-01-01,South,Begur,App,Resolved,Private,StaffC,JE,4\n"
    )
    gz_bytes = gzip.compress(csv_text.encode("utf-8"))
    with httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(200, content=gz_bytes))) as mock_http:
        run_streaming_profile(
            url="https://raw.githubusercontent.com/Vonter/bbmp-citizen-grievances/main/data/citizen-grievances.csv.gz",
            processed_dir=proc_dir,
            client=mock_http,
        )

    prof = client.get("/api/municipal/profiling?city=Bengaluru").json()
    assert prof["empty"] is False
    assert prof["overview"]["total_records"] == 3
    assert prof["overview"]["unique_ward_count"] == 2
    assert prof["overview"]["out_of_range_dates"] == 1
    assert prof["geographic"]["spatial_analysis_possible"] is False
    assert prof["privacy_audit"]["total_inline_pii_hits"] == 0
    # Default excludes 1900-01 anomaly date
    assert [m["month"] for m in prof["temporal"]["by_month"]] == ["2024-06", "2025-07"]

    # Date filter & include_anomaly_dates check
    prof_2025 = client.get("/api/municipal/profiling?city=Bengaluru&date_from=2025-01-01&date_to=2025-12-31").json()
    assert [m["month"] for m in prof_2025["temporal"]["by_month"]] == ["2025-07"]
    assert prof_2025["temporal"]["filtered_month_total"] == 1

    prof_anom = client.get("/api/municipal/profiling?city=Bengaluru&include_anomaly_dates=true").json()
    assert [m["month"] for m in prof_anom["temporal"]["by_month"]] == ["1900-01", "2024-06", "2025-07"]

    # Category filter filters category & top_subcategories cleanly without cross-tab fabrication
    prof_cat = client.get("/api/municipal/profiling?city=Bengaluru&category=Electrical").json()
    assert len(prof_cat["categories"]["categories"]) == 1
    assert prof_cat["categories"]["categories"][0]["category"] == "Electrical"
    assert len(prof_cat["categories"]["top_subcategories"]) == 1

    # Mangaluru stays completely isolated
    mng_prof = client.get("/api/municipal/profiling?city=Mangaluru").json()
    assert mng_prof["empty"] is True
    assert client.get("/api/municipal/profiling/export?city=Mangaluru&artifact=ward_statistics&format=csv").status_code == 404

    # Aggregate downloads with CSV formula neutralization
    dl_wards = client.get("/api/municipal/profiling/export?city=Bengaluru&artifact=ward_statistics&format=csv")
    assert dl_wards.status_code == 200
    assert "text/csv" in dl_wards.headers["content-type"]
    assert "'=SUM(1+1)" in dl_wards.text
    assert "StaffA" not in dl_wards.text

    assert client.get("/api/municipal/profiling/export?city=Bengaluru&artifact=monthly_trends&format=json").status_code == 200
    assert client.get("/api/municipal/profiling/export?city=Bengaluru&artifact=status_statistics&format=csv").status_code == 200
    assert client.get("/api/municipal/profiling/export?city=Bengaluru&artifact=profiling_report&format=md").status_code == 200
    assert client.get("/api/municipal/profiling/export?city=Bengaluru&artifact=data_quality_metrics&format=csv").status_code == 400


def test_municipal_risk_api_and_official_review_override(municipal_client):
    import json

    client, proc_dir = municipal_client
    b_dir = proc_dir / "bengaluru"
    b_dir.mkdir(parents=True, exist_ok=True)

    # Empty state cleanly isolated
    assert client.get("/api/municipal/risk?city=Mangaluru").json()["empty"] is True
    assert client.get("/api/municipal/risk?city=Bengaluru").json()["empty"] is True

    sample = [
        {
            "city": "Bengaluru",
            "municipality": "BBMP",
            "source_id": "BBMP_SAHAAYA_GRIEVANCES",
            "source_ids": ["BBMP_SAHAAYA_GRIEVANCES"],
            "complaint_id": "C-10",
            "category": "Electrical",
            "subcategory": "Street Light Not Working",
            "ward": "Horamavu",
            "grievance_date": "2026-08-21",
            "status": "Registered",
        },
        {
            "city": "Bengaluru",
            "municipality": "BBMP",
            "source_id": "BBMP_SAHAAYA_GRIEVANCES",
            "source_ids": ["BBMP_SAHAAYA_GRIEVANCES"],
            "complaint_id": "C-11",
            "category": "Electrical",
            "subcategory": "Street Light Not Working",
            "ward": "Horamavu",
            "grievance_date": "2026-08-22",
            "status": "ReOpen",
        },
    ]
    (b_dir / "complaints.json").write_text(json.dumps(sample), encoding="utf-8")

    r_risk = client.get("/api/municipal/risk?city=Bengaluru")
    assert r_risk.status_code == 200
    body = r_risk.json()
    assert body["empty"] is False
    assert len(body["recommendations"]) == 1
    rec = body["recommendations"][0]
    rec_id = rec["recommendation_id"]
    orig_score = rec["risk_score"]
    assert rec["verification_status"] == "pending_municipal_verification"

    # Official review with short reason fails 422; unknown ID returns 404
    assert client.put(
        f"/api/municipal/risk/recommendations/{rec_id}/review?city=Bengaluru",
        json={"decision": "approved", "reason": "ok", "reviewer_role": "JE"},
    ).status_code == 422
    assert client.put(
        "/api/municipal/risk/recommendations/REC-UNKNOWN/review?city=Bengaluru",
        json={"decision": "approved", "reason": "Verified in field check", "reviewer_role": "JE"},
    ).status_code == 404

    # Valid review saves override + scrubs any inline PII without altering underlying calculated score
    r_rev = client.put(
        f"/api/municipal/risk/recommendations/{rec_id}/review?city=Bengaluru",
        json={
            "decision": "approved",
            "adjusted_tier": "High",
            "reviewer_role": "BBMP Ward Engineer",
            "reason": "Inspected feeder line; call +919876543210 avoided.",
        },
    )
    assert r_rev.status_code == 200
    after = client.get("/api/municipal/risk?city=Bengaluru").json()["recommendations"][0]
    assert after["risk_score"] == orig_score
    assert after["effective_risk_tier"] == "High"
    assert after["verification_status"] == "approved"
    assert "9876543210" not in after["official_review"]["reason"]
    assert "[REDACTED_PHONE]" in after["official_review"]["reason"]
    assert client.get("/api/municipal/risk?city=Mangaluru").json()["empty"] is True


def test_municipal_optimizer_api_estimates_comparison_and_export(municipal_client):
    import json

    client, proc_dir = municipal_client
    b_dir = proc_dir / "bengaluru"
    b_dir.mkdir(parents=True, exist_ok=True)

    # Empty/isolated city returns empty state & 404 on CSV report
    assert client.post("/api/municipal/optimizer/run", json={"city": "Mangaluru", "budget_inr": 500000}).json()["empty"] is True
    assert client.get("/api/municipal/optimizer/report.csv?city=Mangaluru").status_code == 404

    sample = [
        {
            "city": "Bengaluru",
            "municipality": "BBMP",
            "source_id": "BBMP_SAHAAYA_GRIEVANCES",
            "source_ids": ["BBMP_SAHAAYA_GRIEVANCES"],
            "complaint_id": "OPT-1",
            "category": "Electrical",
            "subcategory": "Street Light Not Working",
            "ward": "Horamavu",
            "grievance_date": "2026-08-21",
            "status": "Registered",
        },
        {
            "city": "Bengaluru",
            "municipality": "BBMP",
            "source_id": "BBMP_SAHAAYA_GRIEVANCES",
            "source_ids": ["BBMP_SAHAAYA_GRIEVANCES"],
            "complaint_id": "OPT-2",
            "category": "Road Maintenance(Engg)",
            "subcategory": "Potholes",
            "ward": "Begur",
            "grievance_date": "2026-08-19",
            "status": "ReOpen",
        },
    ]
    (b_dir / "complaints.json").write_text(json.dumps(sample), encoding="utf-8")

    # Illustrative planning run
    r_opt = client.post(
        "/api/municipal/optimizer/run",
        json={"city": "Bengaluru", "budget_inr": 250000, "crews": 3, "working_days": 5},
    )
    assert r_opt.status_code == 200
    body = r_opt.json()
    assert body["empty"] is False
    assert body["requires_municipal_approval"] is True
    assert body["comparison"]["optimized"]["selected_repairs"] == 2
    assert all(i["cost_status"] == "illustrative_planning_estimate" for i in body["selected"])

    # Strict verified-only without estimates excludes them honestly
    r_strict = client.post(
        "/api/municipal/optimizer/run",
        json={"city": "Bengaluru", "budget_inr": 250000, "crews": 3, "working_days": 5, "require_verified_costs": True},
    )
    assert r_strict.json()["comparison"]["optimized"]["selected_repairs"] == 0
    assert r_strict.json()["candidate_stats"]["missing_estimate_candidates"] == 2

    # Saving verified municipal estimate unlocks item in verified-only mode
    pid = body["selected"][0]["problem_id"]
    assert client.put(
        "/api/municipal/optimizer/estimates/REC-DOES-NOT-EXIST?city=Bengaluru",
        json={"estimated_cost_inr": 50000, "estimated_crew_days": 2.0},
    ).status_code == 404

    r_est = client.put(
        f"/api/municipal/optimizer/estimates/{pid}?city=Bengaluru",
        json={"estimated_cost_inr": 65000, "estimated_crew_days": 2.5, "estimator_role": "BBMP EE"},
    )
    assert r_est.status_code == 200

    r_after = client.post(
        "/api/municipal/optimizer/run",
        json={"city": "Bengaluru", "budget_inr": 250000, "crews": 3, "working_days": 5, "require_verified_costs": True},
    ).json()
    assert r_after["comparison"]["optimized"]["selected_repairs"] == 1
    assert r_after["selected"][0]["cost_status"] == "verified_municipal_estimate"
    assert r_after["selected"][0]["estimated_cost_inr"] == 65000

    # Downloadable CSV work-package report
    r_csv = client.get("/api/municipal/optimizer/report.csv?city=Bengaluru&budget_inr=250000&crews=3&working_days=5")
    assert r_csv.status_code == 200
    assert "text/csv" in r_csv.headers["content-type"]
    assert "SELECTED_PENDING_APPROVAL" in r_csv.text
    assert pid in r_csv.text
