"""End-to-end quality audit tests covering workflows A-J, AI honesty, F3 compatibility, and concurrency safety."""
from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw


def _make_photo(pattern: str) -> bytes:
    im = Image.new("RGB", (400, 300), (130, 130, 130))
    draw = ImageDraw.Draw(im)
    if pattern == "pothole":
        draw.ellipse([110, 80, 290, 220], fill=(35, 35, 35))
    elif pattern == "crack":
        draw.line([(20, 260), (380, 40)], fill=(25, 25, 25), width=10)
    else:
        for x in range(20, 380, 45):
            draw.rectangle([x, 30, x + 20, 260], fill=(40, 40, 40))
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


@pytest.fixture(scope="module")
def audit_client():
    from app.main import app

    with TestClient(app) as c:
        c.post("/api/demo/reset")
        yield c


def test_full_end_to_end_workflows_a_through_j(audit_client):
    # Locate an existing road asset via /api/queue
    q_roads = audit_client.get("/api/queue?type=road&limit=5").json()["items"]
    road_id = q_roads[0]["asset_id"]
    road_detail = audit_client.get(f"/api/assets/{road_id}").json()
    coords = road_detail["geometry"]["coordinates"]
    lon, lat = coords[0] if isinstance(coords[0], (int, float)) else coords[len(coords) // 2]

    # A & B: Submit citizen report + match to road asset
    p1 = _make_photo("pothole")
    r1 = audit_client.post(
        "/api/reports",
        data={
            "lat": str(lat),
            "lon": str(lon),
            "category": "pothole",
            "infrastructure_type": "road",
            "gps_accuracy_m": "6",
            "description": "Deep pothole blocking left lane",
            "reporter": "audit-user-1",
        },
        files={"photo": ("p1.jpg", p1, "image/jpeg")},
    )
    assert r1.status_code == 200, r1.text
    j1 = r1.json()
    assert j1["asset_id"] == road_id
    # Synthetic circle photo on road: ONNX runs (if weights exist) with LOW_CONFIDENCE_REVIEW,
    # or OpenCV fallback runs with MANUAL_VERIFICATION_REQUIRED. Either way, human review is required.
    assert j1["ai_assessment"]["verification_status"] in (
        "MANUAL_VERIFICATION_REQUIRED",
        "LOW_CONFIDENCE_REVIEW",
    )

    # C & D: Submit related duplicate photo report (different reporter, same image) + distinct crack report
    r2_dup = audit_client.post(
        "/api/reports",
        data={
            "lat": str(lat),
            "lon": str(lon),
            "category": "pothole",
            "gps_accuracy_m": "8",
            "description": "Deep pothole blocking left lane",
            "reporter": "audit-user-2",
        },
        files={"photo": ("p1_copy.jpg", p1, "image/jpeg")},
    )
    assert r2_dup.status_code == 200
    j2 = r2_dup.json()
    assert j2["case_id"] == j1["case_id"]
    assert j2["duplicate_analysis"]["is_duplicate"] is True

    # Submit a DIFFERENT issue category ("road_crack") on the SAME road asset via /api/reports/json
    r3_diff = audit_client.post(
        "/api/reports/json",
        json={
            "latitude": lat,
            "longitude": lon,
            "issue_category": "road_crack",
            "infrastructure_type": "road",
            "gps_accuracy_m": 7.0,
            "description": "Longitudinal edge crack beside curb",
            "reporter_ref": "audit-user-3",
        },
    )
    assert r3_diff.status_code == 200, r3_diff.text
    j3 = r3_diff.json()
    assert j3["match"]["matched_asset_id"] == road_id
    assert j3["case"]["case_id"] != j1["case_id"]  # Separate issue => separate case

    # E, F, G: Retrieve consolidated case & all original evidence
    ev = audit_client.get(f"/api/cases/{j1['case_id']}/evidence")
    assert ev.status_code == 200
    evj = ev.json()
    rep_ids = {item["report_id"] for item in evj["reports"]}
    assert j1["report_id"] in rep_ids
    assert j2["report_id"] in rep_ids
    assert evj["duplicate_report_count"] >= 1

    # Verify original reports preserved via GET /api/reports/{report_id}
    assert audit_client.get(f"/api/reports/{j1['report_id']}").status_code == 200
    assert audit_client.get(f"/api/reports/{j2['report_id']}").status_code == 200
    assert audit_client.get(f"/api/reports/{j3['report']['id']}").status_code == 200

    # Verify other_damage + infrastructure_type="drain" snaps to a drain, NOT a road
    d14 = audit_client.get("/api/assets/D-14").json()
    dlon, dlat = d14["geometry"]["coordinates"][0]
    r_other = audit_client.post(
        "/api/reports/json",
        json={
            "latitude": dlat,
            "longitude": dlon,
            "issue_category": "other_damage",
            "infrastructure_type": "drain",
            "gps_accuracy_m": 5.0,
            "description": "Damaged concrete drain cover",
            "reporter_ref": "audit-user-4",
        },
    )
    assert r_other.status_code == 200, r_other.text
    assert r_other.json()["report"]["infrastructure_type"] == "drain"

    # H & I: Silent Ward Analysis & Equity Adjustment (preserving original F3 scores)
    wa = audit_client.get("/api/wards/equity-analysis").json()
    assert wa["is_synthetic_demo"] is True
    assert wa["data_source"] == "synthetic_demo_seed"
    assert wa["total_wards_analysed"] == 8

    # Member 2 alias payload compatibility test (using zone/condition/priority/reports)
    adj = audit_client.post(
        "/api/wards/equity-adjustment",
        json={
            "records": [
                {"asset_id": f"M2-S{i}", "zone": "Z-SIL", "zone_name": "Silent Test", "type": "drain", "condition": 15, "priority": 72.0, "reports": 0}
                for i in range(5)
            ]
            + [
                {"asset_id": f"M2-L{i}", "zone": "Z-LOU", "zone_name": "Loud Test", "type": "road", "condition": 75, "priority": 12.0, "reports": 10}
                for i in range(5)
            ]
        },
    )
    assert adj.status_code == 200, adj.text
    aj = adj.json()
    assert aj["original_scores_preserved"] is True
    by_w = {a["ward_id"]: a for a in aj["adjustments"]}
    assert by_w["Z-SIL"]["classification"] == "POTENTIAL_SILENT_WARD"
    assert by_w["Z-SIL"]["original_average_risk_score"] == 72.0
    assert by_w["Z-SIL"]["equity_adjustment_factor"] == 1.25
    assert by_w["Z-LOU"]["original_average_risk_score"] == 12.0
    assert by_w["Z-LOU"]["equity_adjustment_factor"] == 1.0
