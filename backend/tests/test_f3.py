"""F3: cross-asset risk score, cascade, 0-100 index and policy weights."""
from app.engine.scoring import (
    CASCADE_BONUS, DEFAULT_WEIGHTS, max_priority, pof, priority_from_terms, priority_index, score,
)
from app.engine.constants import risk_class

ROAD = {"id": "R-1", "type": "road", "condition": 30, "install_year": 2008, "design_life_years": 15,
        "last_inspection_days": 500, "past_failures": 2, "usage": 0.9, "flood_zone": True, "road_class": "primary",
        "near_hospital_m": None, "near_school_m": None, "near_market_m": None, "population_served": 9000}


def test_brief_example_drain_outranks_road():
    w = DEFAULT_WEIGHTS
    road = priority_from_terms(3, 3, 0.6, 0.2, 0, w)    # RD-025
    drain = priority_from_terms(5, 5, 0.9, 0.9, 0.4, w)  # DR-014
    assert drain > road
    assert priority_index(drain, w) > priority_index(road, w)
    # by hand: 3 × 3 × 1.36 × 1.2 × 1.0 = 14.69 ; 5 × 5 × 1.54 × 1.9 × 1.2 = 87.78
    assert abs(road - 14.688) < 1e-3 and abs(drain - 87.78) < 1e-3


def test_cascade_adds_half_a_point_and_caps_at_five():
    base, _ = pof(ROAD)
    raised, parts = pof(ROAD, cascade=(CASCADE_BONUS, "D-7"))
    assert abs(raised - min(5.0, base + 0.5)) < 1e-9
    worst = {**ROAD, "condition": 0, "install_year": 1950, "last_inspection_days": 2000, "past_failures": 9}
    assert pof(worst, severity=5, cascade=(CASCADE_BONUS, "D-7"))[0] == 5.0
    s = score(ROAD, DEFAULT_WEIGHTS, 0, 0, 0, cascade=(CASCADE_BONUS, "D-7"))
    labels = [f["label"] for f in s.factors(ROAD)["pof"]]
    assert "Raised by blocked drain D-7" in labels


def test_cascade_in_the_city(fresh):
    s = fresh.snapshot
    raised = [aid for aid, sc in s.scores.items() if sc.cascade_from]
    assert raised and all(fresh.assets[a]["type"] == "road" for a in raised)
    for aid in raised[:20]:
        src = s.scores[aid].cascade_from
        assert fresh.assets[src]["type"] == "drain" and round(s.scores[src].pof, 2) >= 4


def test_sub_factors_sum_to_pof_and_cof(fresh):
    s = fresh.snapshot
    for aid in ("D-14", s.queue[1]["asset_id"], s.queue[-1]["asset_id"]):
        sc, a = s.scores[aid], fresh.assets[aid]
        f = sc.factors(a)
        assert abs(1 + sum(x["points"] for x in f["pof"]) - sc.pof) < 0.01
        assert abs(1 + sum(x["points"] for x in f["cof"]) - sc.cof) < 0.01
        assert {x["key"] for x in f["pof"]} >= {"condition", "severity", "age", "inspection", "failures"}
        assert {x["key"] for x in f["cof"]} == {"importance", "population", "sensitive", "flood_zone", "criticality"}


def test_index_is_bounded_0_to_100():
    for w in (DEFAULT_WEIGHTS, {**DEFAULT_WEIGHTS, "evidence": 3, "flood": 0, "equity": 0},
              {**DEFAULT_WEIGHTS, "evidence": 0, "flood": 3, "equity": 3}):
        assert priority_index(max_priority(w), w) == 100
        assert priority_index(priority_from_terms(1, 1, 0, 0, 0, w), w) >= 0
        worst = {**ROAD, "condition": 0, "install_year": 1950, "last_inspection_days": 2000, "past_failures": 9,
                 "near_hospital_m": 0, "population_served": 99999, "usage": 1.0}
        assert 0 <= score(worst, w, 1, 1, 1, severity=5).index <= 100


def test_index_and_bands_in_the_city(fresh):
    for sc in fresh.snapshot.scores.values():
        assert 0 <= sc.index <= 100 and sc.risk_class == risk_class(sc.index)


def test_all_five_types_are_queued(fresh):
    assert {q["type"] for q in fresh.snapshot.queue} == {"road", "drain", "streetlight", "water", "building"}


def test_weight_change_reranks(fresh):
    from app.repository import now, policy_versions

    before = [q["asset_id"] for q in fresh.snapshot.queue]
    v, w = fresh.policy()
    fresh.repo.add(policy_versions, {"version": v + 1, "weights": {**w, "evidence": 3.0, "flood": 0.0},
                                     "author": "test", "note": "", "created_at": now()})
    fresh.recompute()
    q = fresh.snapshot.queue
    after = [x["asset_id"] for x in q]
    assert fresh.snapshot.weights_version == v + 1 and after != before
    unpinned = [x for x in q if not x["override"]]
    assert all(a["priority"] >= b["priority"] for a, b in zip(unpinned, unpinned[1:]))


def test_reason_names_at_most_three_factors(fresh):
    for q in fresh.snapshot.queue[:30]:
        assert q["reason"].endswith(".") and q["reason"].count(", ") <= 4
