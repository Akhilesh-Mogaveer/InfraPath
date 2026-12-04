import math

from app.engine.constants import risk_class
from app.engine.scoring import DEFAULT_WEIGHTS, cof, pof, reason, score

A = {"id": "D-1", "type": "drain", "condition": 10, "install_year": 1990, "design_life_years": 30,
     "last_inspection_days": 400, "past_failures": 4, "usage": 0.9, "flood_zone": True,
     "near_hospital_m": 140, "near_hospital_name": "City Hospital", "near_school_m": 600, "near_school_name": "S",
     "near_market_m": None, "near_market_name": None, "population_served": 20000, "road_class": "primary"}


def test_scales():
    p, _ = pof(A)
    c, _ = cof(A, DEFAULT_WEIGHTS)
    assert 1 <= p <= 5 and 1 <= c <= 5


def test_product_formula_and_contributions():
    s = score(A, DEFAULT_WEIGHTS, E=0.8, D=1.0, Q=0.5)
    w = DEFAULT_WEIGHTS
    expected = s.pof * s.cof * (1 + w["evidence"] * 0.8) * (1 + w["flood"] * 1.0) * (1 + w["equity"] * 0.5)
    assert math.isclose(s.priority, expected, rel_tol=1e-3)
    assert math.isclose(sum(s.contributions.values()), 1.0, abs_tol=1e-3)
    assert set(s.contributions) == {"condition", "consequence", "evidence", "monsoon", "equity"}


def test_worse_condition_raises_priority():
    a = score(A, DEFAULT_WEIGHTS, 0, 0, 0).priority
    b = score({**A, "condition": 80}, DEFAULT_WEIGHTS, 0, 0, 0).priority
    assert a > b


def test_safety_weight_moves_cof():
    lo = cof(A, {**DEFAULT_WEIGHTS, "safety": 0})[0]
    hi = cof(A, {**DEFAULT_WEIGHTS, "safety": 2})[0]
    assert hi > lo


def test_reason_is_deterministic_and_specific():
    s = score(A, DEFAULT_WEIGHTS, E=0.95, D=1.0, Q=0)
    rain = {"active": True, "max_mm": 38, "max_day": "Thursday"}
    r1 = reason(A, s, rain, "Pumpwell", 12, 11, 9.4)
    r2 = reason(A, s, rain, "Pumpwell", 12, 11, 9.4)
    assert r1 == r2
    assert r1.startswith("Severe silt build-up")
    assert "140 m from City Hospital" in r1
    assert r1.endswith(".")


def test_risk_class_monotonic():
    assert [risk_class(x) for x in (1, 10, 20, 40, 100)] == [0, 1, 2, 3, 4]
