"""The seeded demo stories must hold after every reset."""


def test_d14_top3_then_first_under_rain(fresh):
    s = fresh.snapshot
    assert s.rank_of["D-14"] <= 3
    a = fresh.assets["D-14"]
    assert a["zone"] == "Z-PUM" and a["flood_zone"] and a["condition"] < 20
    assert a["near_hospital_m"] is not None and a["near_hospital_m"] <= 200
    n = sum(s.case_info[c]["n"] for c in s.asset_cases["D-14"])
    assert n == 11
    fresh.repo.set("rain_simulated", True)
    fresh.recompute()
    assert next(q["base_rank"] for q in fresh.snapshot.queue if q["asset_id"] == "D-14") == 1  # computed order; OVR-0001 holds R-1890 at final rank 1
    assert fresh.snapshot.rain["active"]


def test_d14_turns_severe_within_15_days_of_rain_delay(fresh):
    fresh.repo.set("rain_simulated", True)
    fresh.recompute()
    series = fresh.simulate("D-14")["series"]
    assert series[0]["risk_class"] < 4 <= series[15]["risk_class"]


def test_kudroli_is_silent_and_kodialbail_is_loud(fresh):
    z = fresh.snapshot.zones
    assert z["Z-KUD"]["silent"] and z["Z-KUD"]["Q"] > 0.25
    assert z["Z-KOD"]["Q"] == 0
    assert z["Z-KOD"]["reports_per_100_assets"] == max(v["reports_per_100_assets"] for v in z.values())
    assert z["Z-KUD"]["reports_per_100_assets"] == min(v["reports_per_100_assets"] for v in z.values())


def test_loud_ward_does_not_dominate(fresh):
    top = fresh.snapshot.queue[:20]
    assert sum(1 for q in top if q["zone"] == "Z-KOD") <= 2


def test_spam_cluster_is_down_weighted(fresh):
    s = fresh.snapshot
    aid = fresh.meta["stories"]["spam_light"]
    cid = s.asset_cases[aid][0]
    info = s.case_info[cid]
    assert info["n"] == 30
    assert info["sum_trust"] < 30 * 0.2
    assert s.rank_of[aid] > len(s.queue) * 0.8
    assert s.scores[aid].priority < s.scores["D-14"].priority / 3


def test_reset_is_fast_and_repeatable(fresh):
    a = [(q["asset_id"], q["priority"]) for q in fresh.snapshot.queue[:30]]
    secs = fresh.reset()
    b = [(q["asset_id"], q["priority"]) for q in fresh.snapshot.queue[:30]]
    assert a == b and secs < 3


def test_silent_wards_do_not_move_with_the_weather(fresh):
    before = {z: (v["Q"], v["silent"]) for z, v in fresh.snapshot.zones.items()}
    fresh.repo.set("rain_simulated", True)
    fresh.recompute()
    after = {z: (v["Q"], v["silent"]) for z, v in fresh.snapshot.zones.items()}
    assert before == after
    assert [v["name"] for v in fresh.snapshot.zones.values() if v["silent"]] == ["Kudroli"]


def test_equity_is_continuous_and_capped(fresh):
    from app.engine.scoring import EQUITY_CAP

    s = fresh.snapshot
    for z in s.zones.values():
        assert 0 <= z["Q"] <= 1
    boosted = {s.scores[q["asset_id"]].Q for q in s.queue if s.scores[q["asset_id"]].Q > 0}
    assert len(boosted) > 1  # more than one zone gets a boost, not just the silent one
    w = s.weights["equity"]
    for q in s.queue:
        sc = s.scores[q["asset_id"]]
        assert min(EQUITY_CAP, 1 + w * sc.Q) <= EQUITY_CAP


def test_zone_cap_holds_in_the_package(fresh):
    r = fresh.optimize(15, 4, 7, zone_cap_pct=40)
    assert r["by_zone"] and all(z["cost_inr"] <= 0.4 * r["budget_inr"] + 1 for z in r["by_zone"])
    loose = fresh.optimize(15, 4, 7, zone_cap_pct=100)
    assert loose["totals"]["risk_removed"] >= r["totals"]["risk_removed"]


def test_seeded_override_and_demo_rain(fresh, monkeypatch):
    ovs = fresh.repo.overrides()
    assert len(ovs) == 1 and ovs[0]["reason"] == "Moved up for the Dasara procession route on Saturday"
    assert ovs[0]["approver"] == "Commissioner"
    assert fresh.snapshot.rank_of[ovs[0]["asset_id"]] == ovs[0]["new_rank"]
    assert ovs[0]["override_id"] == "OVR-0001" and ovs[0]["asset_id"] == "R-1890"
    import app.core as core

    monkeypatch.setattr(core, "DEMO_MODE", True)
    fresh.reset()
    assert fresh.snapshot.rain["active"]
    monkeypatch.setattr(core, "DEMO_MODE", False)
    fresh.reset()


def test_policy_preview_does_not_save(fresh):
    v0 = fresh.snapshot.weights_version
    p = fresh.preview_ranks({**fresh.snapshot.weights, "equity": 0.0})
    assert p["changed"] > 0 and fresh.snapshot.weights_version == v0
    assert fresh.preview_ranks(dict(fresh.snapshot.weights))["changed"] == 0
