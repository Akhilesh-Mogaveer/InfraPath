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
    assert fresh.snapshot.rank_of["D-14"] == 1
    assert fresh.snapshot.rain["active"]


def test_d14_turns_severe_within_15_days_of_rain_delay(fresh):
    fresh.repo.set("rain_simulated", True)
    fresh.recompute()
    series = fresh.simulate("D-14")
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
