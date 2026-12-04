"""Sign-in and the operations endpoints: grievances, tasks, inspections, emergencies and citizen reports."""
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from sqlalchemy import text

from app.repository import AppendOnlyError, workflow_events


@pytest.fixture()
def client(fresh):
    from app.main import app

    with TestClient(app) as c:
        c.post("/api/demo/reset")
        yield c


def _login(client, who: str, **kw) -> dict:
    r = client.post("/api/auth/login", json={"email": f"{who}@infrapath.demo", "password": "password123", **kw})
    assert r.status_code == 200, r.text
    return {"authorization": f"Bearer {r.json()['token']}"}


def _photo() -> bytes:
    im = Image.new("RGB", (800, 600), (90, 90, 90))
    d = ImageDraw.Draw(im)
    for i in range(40):
        d.line((i * 20, 0, 800 - i * 20, 600), fill=(240, 240, 240), width=3)
    buf = io.BytesIO()
    im.save(buf, "JPEG")
    return buf.getvalue()


# ---------------------------------------------------------------- auth
def test_login_checks_password_and_portal(client):
    ok = client.post("/api/auth/login", json={"email": "engineer@infrapath.demo", "password": "password123"})
    assert ok.status_code == 200 and ok.json()["user"]["role"] == "engineer"
    assert "pw_hash" not in ok.json()["user"] and "salt" not in ok.json()["user"]
    bad = client.post("/api/auth/login", json={"email": "engineer@infrapath.demo", "password": "nope"})
    assert bad.status_code == 401
    wrong_portal = client.post("/api/auth/login", json={"email": "citizen@infrapath.demo", "password": "password123",
                                                        "portal": "authority"})
    assert wrong_portal.status_code == 403


def test_passwords_are_hashed(client):
    from app.main import E

    with E().repo.engine.connect() as c:
        rows = c.execute(text("select pw_hash, salt from users")).fetchall()
    assert rows and all(len(h) == 64 and "password" not in h for h, _ in rows)
    assert len({s for _, s in rows}) == len(rows)  # a salt per account


def test_register_me_and_logout(client):
    r = client.post("/api/auth/register", json={"name": "Asha Rai", "email": "asha.test@example.org",
                                                "password": "longenough1"})
    assert r.status_code == 200
    h = {"authorization": f"Bearer {r.json()['token']}"}
    assert client.get("/api/auth/me", headers=h).json()["user"]["role"] == "citizen"
    assert client.post("/api/auth/register", json={"name": "Asha Rai", "email": "asha.test@example.org",
                                                   "password": "longenough1"}).status_code == 409
    client.post("/api/auth/logout", headers=h)
    assert client.get("/api/auth/me", headers=h).status_code == 401


# ---------------------------------------------------------------- grievances
def test_grievances_come_from_cases(client):
    g = client.get("/api/ops/grievances?limit=1000").json()
    from app.main import E

    assert g["total"] == len(E().snapshot.case_info)
    top = g["items"][0]
    assert top["department"] and top["deadline"] and top["asset_id"] in E().assets
    assert sum(g["counts"].values()) == g["total"]


def test_grievance_workflow_needs_staff_and_follows_order(client):
    staff = _login(client, "engineer")
    citizen = _login(client, "citizen")
    cid = next(x["id"] for x in client.get("/api/ops/grievances?status=Under%20Review").json()["items"])
    url = f"/api/ops/grievances/{cid}"
    assert client.post(f"{url}/status", json={"status": "In Progress"}).status_code == 401
    assert client.post(f"{url}/status", json={"status": "In Progress"}, headers=citizen).status_code == 403
    assert client.post(f"{url}/status", json={"status": "In Progress"}, headers=staff).status_code == 409

    officers = client.get(url).json()["officers"]
    assert client.post(f"{url}/assign", json={"officer": "Somebody Else"}, headers=staff).status_code == 422
    g = client.post(f"{url}/assign", json={"officer": officers[0]}, headers=staff).json()
    assert g["status"] == "Assigned" and g["officer"] == officers[0]
    assert client.post(f"{url}/status", json={"status": "In Progress"}, headers=staff).json()["status"] == "In Progress"

    r = client.post(f"{url}/after-photo", headers=staff, files={"photo": ("after.jpg", _photo(), "image/jpeg")},
                    data={"note": "Cleared and flushed"})
    assert r.status_code == 200 and r.json()["status"] == "Resolved" and r.json()["after_photo_url"]
    # Resolving closes the engine's case, so its evidence leaves the ranking.
    assert client.get(f"/api/cases/{cid}").json()["status"] == "Closed"
    actions = [h["action"] for h in client.get(url).json()["history"]]
    assert "After-repair photo attached" in actions


def test_workflow_events_are_append_only(client):
    from app.main import E

    with pytest.raises(AppendOnlyError):
        E().repo.update_row(workflow_events, workflow_events.c.seq == 1, {"status": "Resolved"})


def test_analytics_add_up(client):
    a = client.get("/api/ops/grievances/analytics").json()
    assert sum(b["total"] for b in a["by_category"]) == a["total"]
    assert sum(a["by_status"].values()) == a["total"]
    assert len(a["daily"]) == 14
    assert a["sla_rate"] is None or 0 <= a["sla_rate"] <= 1


# ---------------------------------------------------------------- citizen
def test_citizen_report_is_bound_to_the_account(client):
    citizen = _login(client, "citizen")
    r = client.post("/api/ops/reports", headers=citizen,
                    data={"lat": "12.8696", "lon": "74.8651", "category": "drain_blockage", "note": "Water over the road"})
    assert r.status_code == 200, r.text
    mine = client.get("/api/ops/citizen/reports", headers=citizen).json()
    assert r.json()["case_id"] in [g["id"] for g in mine["items"]]
    assert client.get("/api/ops/citizen/reports", headers=_login(client, "engineer")).status_code == 403
    assert client.post("/api/ops/reports", data={"lat": "12.87", "lon": "74.86", "category": "pothole"}).status_code == 401


# ---------------------------------------------------------------- tasks and inspections
def test_task_lifecycle_moves_one_step_at_a_time(client):
    staff = _login(client, "engineer")
    aid = client.get("/api/ops/tasks?limit=1").json()["items"][0]["asset_id"]
    url = f"/api/ops/tasks/{aid}/status"
    assert client.post(url, json={"status": "In Progress"}, headers=staff).status_code == 409
    assert client.post(url, json={"status": "Assigned"}, headers=staff).status_code == 422  # no officer
    assert client.post(url, json={"status": "Assigned", "officer": "M. Rao (Road Inspector)"}, headers=staff).status_code == 200
    t = client.get("/api/ops/tasks?limit=1").json()["items"][0]
    assert t["status"] == "Assigned" and t["officer"] == "M. Rao (Road Inspector)"


def test_inspection_runs_the_model_and_checks_quality(client):
    staff = _login(client, "engineer")
    r = client.post("/api/ops/inspections", headers=staff, data={"category": "pothole", "asset_id": "R-1890"},
                    files={"photo": ("road.jpg", _photo(), "image/jpeg")})
    assert r.status_code == 200, r.text
    ins = r.json()
    assert 1 <= ins["severity"] <= 5 and 0 <= ins["confidence"] <= 1 and ins["quality"]["usable"]
    dark = io.BytesIO()
    Image.new("RGB", (800, 600), (5, 5, 5)).save(dark, "JPEG")
    q = client.post("/api/ops/inspections", headers=staff, data={"category": "pothole"},
                    files={"photo": ("dark.jpg", dark.getvalue(), "image/jpeg")}).json()["quality"]
    assert not q["usable"] and "too dark" in q["issues"]
    assert client.post("/api/ops/inspections", headers=staff, data={"category": "pothole"},
                       files={"photo": ("x.txt", b"not an image", "text/plain")}).status_code == 422
    assert client.get("/api/ops/inspections").json()["total"] == 2


# ---------------------------------------------------------------- emergencies
def test_emergencies_follow_the_forecast_and_lifecycle(client):
    staff = _login(client, "engineer")
    boss = _login(client, "commissioner")
    client.post("/api/demo/rain", json={"on": True})
    d = client.get("/api/ops/emergencies").json()
    assert d["items"] and all(i["source"] == "forecast" for i in d["items"])
    em = d["items"][0]
    assert em["recommended"]["team_id"]
    url = f"/api/ops/emergencies/{em['id']}"
    assert client.post(f"{url}/advance", json={"status": "Resolved"}, headers=staff).status_code == 409
    it = client.post(f"{url}/assign", json={"team_id": em["recommended"]["team_id"]}, headers=staff).json()
    assert it["status"] == "Team Assigned"
    other = d["items"][1]["id"]
    assert client.post(f"/api/ops/emergencies/{other}/assign", json={"team_id": em["recommended"]["team_id"]},
                       headers=staff).status_code == 409  # team is busy
    for st in ("Response in Progress", "Resolved"):
        assert client.post(f"{url}/advance", json={"status": st}, headers=staff).json()["status"] == st
    assert client.post(f"{url}/advance", json={"status": "Verified Closure"}, headers=staff).status_code == 403
    assert client.post(f"{url}/advance", json={"status": "Verified Closure"}, headers=boss).json()["status"] == "Verified Closure"


def test_registered_incident_is_scored(client):
    staff = _login(client, "engineer")
    body = {"title": "Tree down across road", "type": "Road Blockage", "location": "Bejai Circle", "lon": 74.8452,
            "lat": 12.8862, "affected_people": 1200, "safety": 4, "importance": 3, "access": 5}
    it = client.post("/api/ops/emergencies", json=body, headers=staff).json()
    assert it["id"].startswith("EM-R") and it["score"] == round(sum(p["points"] for p in it["breakdown"]))
    assert client.post("/api/ops/emergencies", json={**body, "lon": 10.0, "lat": 10.0}, headers=staff).status_code == 422
