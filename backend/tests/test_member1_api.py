"""Integration tests for Member 1 REST API endpoints & Swagger docs."""
from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image


@pytest.fixture(scope="module")
def m1_client():
    from app.main import app

    with TestClient(app) as c:
        c.post("/api/demo/reset")
        yield c


def test_openapi_and_health(m1_client):
    health = m1_client.get("/api/health")
    assert health.status_code == 200 and health.json()["ok"] is True

    spec = m1_client.get("/openapi.json")
    assert spec.status_code == 200
    paths = spec.json()["paths"]
    for expected in (
        "/api/reports",
        "/api/reports/{report_id}",
        "/api/reports/detect-duplicates",
        "/api/assets/match",
        "/api/cases",
        "/api/cases/{case_id}/evidence",
        "/api/wards/equity-analysis",
        "/api/wards/{ward_id}/equity",
        "/api/wards/equity-adjustment",
    ):
        assert expected in paths


def test_asset_match_endpoint_and_validation(m1_client):
    d14 = m1_client.get("/api/assets/D-14").json()
    lon, lat = d14["geometry"]["coordinates"][0]
    res = m1_client.post(
        "/api/assets/match",
        json={"latitude": lat, "longitude": lon, "issue_category": "drain_blockage", "gps_accuracy_m": 6.0},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["matched_asset_id"] is not None
    assert body["matching_status"] in ("CONFIRMED", "NEEDS_VERIFICATION")
    assert body["infrastructure_type"] == "drain"

    bad = m1_client.post("/api/assets/match", json={"latitude": 200.0, "longitude": 74.8, "issue_category": "pothole"})
    assert bad.status_code == 422


def test_reports_cases_and_evidence_endpoints(m1_client):
    buf = io.BytesIO()
    Image.new("RGB", (320, 240), (110, 120, 130)).save(buf, format="JPEG")
    d14 = m1_client.get("/api/assets/D-14").json()
    lon, lat = d14["geometry"]["coordinates"][0]

    post = m1_client.post(
        "/api/reports",
        data={
            "lat": str(lat),
            "lon": str(lon),
            "category": "drain_blockage",
            "gps_accuracy_m": "5",
            "description": "Blocked drain mouth near Pumpwell",
            "reporter": "m1-api-tester",
        },
        files={"photo": ("drain.jpg", buf.getvalue(), "image/jpeg")},
    )
    assert post.status_code == 200, post.text
    pj = post.json()
    assert "evidence_trust" in pj
    assert pj["evidence_trust"]["formula"] == "T = 0.25G + 0.20I + 0.25A + 0.30C"

    rep = m1_client.get(f"/api/reports/{pj['report_id']}")
    assert rep.status_code == 200
    assert rep.json()["id"] == pj["report_id"]

    reps = m1_client.get("/api/reports?limit=10")
    assert reps.status_code == 200 and reps.json()["total"] >= 1

    cases = m1_client.get("/api/cases?limit=10")
    assert cases.status_code == 200 and cases.json()["total"] >= 1

    ev = m1_client.get(f"/api/cases/{pj['case_id']}/evidence")
    assert ev.status_code == 200
    assert ev.json()["case_id"] == pj["case_id"]
    assert len(ev.json()["reports"]) >= 1

    dup = m1_client.post(
        "/api/reports/detect-duplicates",
        json={
            "asset_id": pj["asset_id"],
            "issue_category": "drain_blockage",
            "latitude": lat,
            "longitude": lon,
            "reporter_ref": "m1-api-tester",
            "description": "Blocked drain mouth near Pumpwell",
        },
    )
    assert dup.status_code == 200
    assert dup.json()["is_duplicate"] is True

    bad_img = m1_client.post(
        "/api/reports",
        data={"lat": str(lat), "lon": str(lon), "category": "pothole"},
        files={"photo": ("bad.jpg", b"corrupt-bytes", "image/jpeg")},
    )
    assert bad_img.status_code == 422


def test_ward_equity_endpoints(m1_client):
    analysis = m1_client.get("/api/wards/equity-analysis")
    assert analysis.status_code == 200
    aj = analysis.json()
    assert aj["total_wards_analysed"] == 8
    assert aj["potential_silent_wards_count"] >= 1
    assert aj["wards"][0]["ward_name"] == "Kudroli"
    assert aj["wards"][0]["classification"] == "POTENTIAL_SILENT_WARD"

    single = m1_client.get("/api/wards/Z-KUD/equity")
    assert single.status_code == 200
    assert single.json()["equity_adjustment_factor"] > 1.0

    ext = m1_client.post(
        "/api/wards/equity-adjustment",
        json={
            "records": [
                {"asset_id": f"A{i}", "ward_id": "W-SILENT", "risk_score": 85.0, "complaint_count": 0}
                for i in range(5)
            ]
            + [
                {"asset_id": f"B{i}", "ward_id": "W-LOUD", "risk_score": 15.0, "complaint_count": 8}
                for i in range(5)
            ]
        },
    )
    assert ext.status_code == 200
    ej = ext.json()
    assert ej["original_scores_preserved"] is True
    assert ej["adjustments"][0]["ward_id"] == "W-SILENT"
    assert ej["adjustments"][0]["classification"] == "POTENTIAL_SILENT_WARD"
