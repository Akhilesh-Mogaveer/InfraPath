"""F6: monsoon trigger, D, escalation, cost of delay and forecast fallback."""
import pytest

from app.engine.monsoon import delay_risk

DRAIN = {"type": "drain", "flood_zone": True}
LIGHT = {"type": "streetlight", "flood_zone": True}
ROAD_LOW = {"type": "road", "flood_zone": True}


def test_d_formula_above_and_below_threshold():
    assert delay_risk(DRAIN, 41, 25)[0] == pytest.approx(0.82)
    assert delay_risk(DRAIN, 60, 25)[0] == pytest.approx(1.0)
    assert delay_risk(ROAD_LOW, 41, 25)[0] == pytest.approx(0.7 * 0.82)
    assert delay_risk(DRAIN, 10, 25)[0] == pytest.approx(0.04)   # below threshold: near zero
    assert delay_risk(DRAIN, 0, 25)[0] == 0
    assert delay_risk(LIGHT, 41, 25)[0] < 0.05                     # streetlights barely move
    assert "threshold" in delay_risk(DRAIN, 41, 25)[1]


def test_drain_escalates_and_streetlight_does_not(fresh):
    dry = fresh.snapshot.scores
    fresh.repo.set("rain_simulated", True)
    fresh.recompute()
    s = fresh.snapshot
    assert s.rain["active"] and s.rain["source"] == "simulated" and s.rain["max_mm"] == 41
    assert "D-14" in s.escalated and next(q["base_rank"] for q in s.queue if q["asset_id"] == "D-14") == 1  # computed order; OVR-0001 holds R-1890 at final rank 1
    assert all(fresh.assets[a]["type"] in ("drain", "road") for a in s.escalated)
    lights = [q["asset_id"] for q in s.queue if q["type"] == "streetlight"]
    assert lights and not any(a in s.escalated for a in lights)
    for a in lights:
        assert s.scores[a].priority <= dry[a].priority * 1.05
    assert s.scores["D-14"].priority >= dry["D-14"].priority * 1.5


def test_threshold_is_policy(fresh):
    from app.repository import now, policy_versions

    fresh.repo.set("rain_simulated", True)
    v, w = fresh.policy()
    fresh.repo.add(policy_versions, {"version": v + 1, "weights": {**w, "rain_threshold_mm": 50.0},
                                     "author": "test", "note": "", "created_at": now()})
    fresh.recompute()
    s = fresh.snapshot
    assert s.rain["threshold"] == 50 and not s.rain["active"] and not s.escalated
    assert s.scores["D-14"].D < 0.1


def test_simulator_is_monotone(fresh):
    fresh.repo.set("rain_simulated", True)
    fresh.recompute()
    for aid in ("D-14", fresh.snapshot.queue[10]["asset_id"], fresh.snapshot.queue[-1]["asset_id"]):
        sr = fresh.simulate(aid)["series"]
        assert sr[30]["index"] >= sr[15]["index"] >= sr[0]["index"]
        assert all(0 <= p["index"] <= 100 for p in sr)
    # rain speeds a drain's growth by (1 + D); dry weather leaves the base rate
    wet = fresh.simulate("D-14")["assumption"]
    assert wet["multiplier"] == pytest.approx(1 + fresh.snapshot.scores["D-14"].D)
    fresh.repo.set("rain_simulated", False)
    fresh.recompute()
    assert fresh.simulate("D-14")["assumption"]["multiplier"] == 1.0
    assert fresh.simulate(next(q["asset_id"] for q in fresh.snapshot.queue if q["type"] == "streetlight"))["assumption"]["multiplier"] == 1.0


def test_forecast_falls_back_when_offline(fresh, monkeypatch, tmp_path):
    import json
    import time

    import app.core as core

    def offline(*a, **k):
        raise OSError("network disabled")

    monkeypatch.setattr(core.httpx, "get", offline)
    e = fresh
    try:
        # 1. live values in memory go stale, the refetch fails: keep the last values, marked cached
        e._forecast = {z: {"days": [{"date": "2026-12-04", "day": "Friday", "mm": 30.0}], "source": "live",
                           "_t": time.time() - 7200, "fetched_at": None} for z in e.zones}
        e._fetch_zones(list(e.zones))
        w = e.weather()
        assert w["source"] == "cached" and w["max_mm"] == 30.0 and "cached" in w["note"]

        # 2. nothing in memory, a cache file on disk: served from disk
        monkeypatch.setattr(core, "CACHE", tmp_path)
        (tmp_path / "weather_zones.json").write_text(json.dumps(
            {z: {"fetched": time.time(), "days": [{"date": "2026-12-04", "day": "Friday", "mm": 12.0}]} for z in e.zones}))
        e._forecast = {}
        assert e.weather()["max_mm"] == 12.0

        # 3. no memory, no disk, no network: 0 mm and a visible note
        (tmp_path / "weather_zones.json").unlink()
        e._forecast = {}
        w = e.weather()
        assert w["source"] == "unavailable" and w["max_mm"] == 0 and not w["active"]
        assert "unavailable" in w["note"].lower()
        e.recompute()
        assert e.snapshot.scores["D-14"].D == 0
    finally:
        e._forecast = {}


def test_api_contract(fresh):
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        c.post("/api/demo/reset")
        s = c.post("/api/demo/rain", json={"on": True}).json()
        assert s["rain"]["source"] == "simulated" and s["escalated"] == s["drains_escalated"] + s["roads_escalated"]
        w = c.get("/api/weather").json()
        assert len(w["zones"]) == 8 and [d["mm"] for d in w["days"]] == [18, 41, 33]
        q = c.get("/api/queue?escalated=true&limit=2000").json()
        assert q["total"] == s["escalated"] and all(i["escalated"] for i in q["items"])
        assert min(q["items"], key=lambda i: i["computed_rank"])["asset_id"] == "D-14"  # computed order; OVR-0001 holds R-1890 at final rank 1
        d = c.get("/api/queue?type=drain_reach&limit=50").json()
        assert d["items"] and all(i["type"] == "drain" for i in d["items"])
        assert c.get("/api/queue?type=water_line").json()["items"][0]["type"] == "water"
        sim = c.get("/api/assets/D-14/simulate?days=15").json()
        assert [r["day"] for r in sim["readouts"]] == [0, 15, 30] and sim["at"]["day"] == 15
        assert "not a validated flood model" in sim["label"]
        pol = c.get("/api/policy").json()["weights"]
        r = c.put("/api/policy", json={**pol, "rain_threshold_mm": 45, "author": "test"}).json()
        assert r["weights"]["rain_threshold_mm"] == 45
        assert c.get("/api/weather").json()["threshold"] == 45
        c.post("/api/demo/rain", json={"on": False})
        c.post("/api/demo/reset")
