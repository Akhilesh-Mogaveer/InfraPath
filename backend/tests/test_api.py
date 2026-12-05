"""Demo script, end to end, through the HTTP API."""
import io
import time

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def client():
    from app.main import app

    with TestClient(app) as c:
        c.post("/api/demo/reset")
        yield c


def test_queue_fast(client):
    client.get("/api/queue?limit=20")
    t = time.perf_counter()
    r = client.get("/api/queue?limit=20")
    assert r.status_code == 200 and len(r.json()["items"]) == 20
    assert (time.perf_counter() - t) < 0.3


def test_demo_script(client):
    # 2. citizen report at Pumpwell snaps to D-14 and joins its case
    r = client.post("/api/demo/scripted-report").json()
    assert r["asset_id"] == "D-14" and r["joined"] and r["report_count"] == 12 and r["rank"] <= 3
    assert client.get(f"/api/track/{r['case_id']}").json()["report_count"] == 12
    assert "reporter_history" not in client.get(f"/api/track/{r['case_id']}").json()["reports"][0]
    # 3. explain
    ex = client.get("/api/assets/D-14/explain").json()
    assert abs(sum(ex["contributions"].values()) - 1) < 0.01
    # 4. rain
    s = client.post("/api/demo/rain", json={"on": True}).json()
    assert s["rain"]["active"] and s["drains_escalated"] > 0
    # D-14 tops the computed order; the seeded OVR-0001 keeps R-1890 first in the final order
    top = client.get("/api/queue?limit=2").json()["items"]
    assert top[0]["asset_id"] == "R-1890" and top[0]["override"]["id"] == "OVR-0001"
    assert top[1]["asset_id"] == "D-14" and top[1]["computed_rank"] == 1
    sim = client.get("/api/assets/D-14/simulate?days=15").json()
    assert sim["at"]["risk_class"] == 4
    # 5. equity
    eq = client.get("/api/equity").json()
    assert eq["zones"][0]["name"] == "Kudroli" and eq["zones"][0]["silent"]
    # 6. planner
    p = client.post("/api/optimize", json={"budget_lakh": 15, "crews": 4, "days": 7}).json()
    assert p["totals"]["cost_inr"] <= 1500000 and p["multiplier"] > 1
    # 7. override needs a reason
    target = p["selected"][-1]["asset_id"]
    bad = client.post("/api/overrides", json={"asset_id": target, "to_rank": 2, "reason": "short", "approver": "Commissioner", "actor_role": "engineer"})
    assert bad.status_code == 422
    ok = client.post("/api/overrides", json={"asset_id": target, "to_rank": 2,
                                             "reason": "Access road for the school reopening on Monday", "approver": "Executive Engineer", "actor_role": "engineer"})
    assert ok.status_code == 200 and ok.json()["rank"] == 2
    assert client.get("/api/overrides").json()["items"][0]["reason"].startswith("Access road")
    # 8. PDF
    pdf = client.get(f"/api/export/justification.pdf?packageId={p['id']}")
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF" and len(pdf.content) > 20000
    # 9. reset
    t = time.perf_counter()
    assert client.post("/api/demo/reset").json()["ok"]
    assert time.perf_counter() - t < 3
    # back to the one seeded override
    assert [o["reason"] for o in client.get("/api/overrides").json()["items"]] == ["Moved up for the Dasara procession route on Saturday"]


def test_policy_versioning(client):
    before = client.get("/api/policy").json()
    w = {**before["weights"], "equity": 1.0}
    after = client.put("/api/policy", json={**w, "author": "Commissioner"}).json()
    assert after["version"] == before["version"] + 1
    assert after["versions"][0]["diff"]["equity"] == [before["weights"]["equity"], 1.0]


def test_photo_report_and_provisional_asset(client):
    from PIL import Image

    b = io.BytesIO()
    Image.new("RGB", (80, 60), (120, 110, 100)).save(b, "JPEG")
    # far from any building footprint inside a zone -> provisional building
    r = client.post("/api/reports", data={"lat": "12.8790", "lon": "74.8450", "category": "building_damage",
                                          "gps_accuracy_m": "9"}, files={"photo": ("x.jpg", b.getvalue(), "image/jpeg")})
    assert r.status_code == 200, r.text
    j = r.json()
    assert set(j["trust"]["components"]) == {"gps", "photo", "severity", "reporter", "time"}
    if j["provisional"]:
        assert j["asset_id"].startswith("P-")
