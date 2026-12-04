from app.engine.equity import equity, percentile_ranks


def test_percentiles():
    p = percentile_ranks({"a": 1, "b": 2, "c": 3})
    assert p == {"a": 0.0, "b": 0.5, "c": 1.0}


def test_silent_ward_detection():
    risk = {"quiet": 10, "loud": 1, "mid": 5}
    complaints = {"quiet": 0.1, "loud": 9, "mid": 4}
    res = equity(risk, complaints)
    assert res["quiet"]["silent"] and res["quiet"]["Q"] == 1.0
    assert res["loud"]["Q"] == 0 and not res["loud"]["silent"]
