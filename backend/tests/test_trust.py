from app.engine.trust import TRUST_WEIGHTS, case_evidence, gps_component, is_duplicate, trust_score


def good(**kw):
    base = dict(accuracy_m=6, has_photo=True, duplicate=False, severity=4.5, confidence=0.85, valid_reports=4,
                flagged=False, others_in_burst=0)
    return trust_score(**{**base, **kw})


def spam(**kw):
    base = dict(accuracy_m=140, has_photo=True, duplicate=True, severity=1.3, confidence=0.3, valid_reports=0,
                flagged=False, others_in_burst=12)
    return trust_score(**{**base, **kw})


def test_weights_sum_to_one():
    assert abs(sum(TRUST_WEIGHTS.values()) - 1) < 1e-9


def test_components_are_bounded_and_exposed():
    r = good()
    assert set(r.components) == set(TRUST_WEIGHTS)
    assert all(0 <= v <= 1 for v in r.components.values())
    assert 0.8 < r.trust <= 1


def test_gps_component_linear():
    assert gps_component(10) == 1 and gps_component(100) == 0 and 0.4 < gps_component(55) < 0.6


def test_volume_saturates_spam_cannot_beat_one_verified_defect():
    fifty_spam = case_evidence([spam().trust] * 50)
    assert fifty_spam < 1.0
    # evidence enters as (1 + w_e·E): even maximal spam evidence adds at most w_e
    one = case_evidence([good().trust])
    assert spam().trust < 0.15
    assert case_evidence([spam().trust] * 3) < one


def test_duplicate_detection_by_hamming():
    h = "f0f0f0f0f0f0f0f0"
    near = "f0f0f0f0f0f0f0f1"
    far = "0f0f0f0f0f0f0f0f"
    assert is_duplicate(near, [int(h, 16)])
    assert not is_duplicate(far, [h])
    assert not is_duplicate(None, [h])
