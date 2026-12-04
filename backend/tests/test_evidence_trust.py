"""Tests for Module A-D Evidence Trust Engine (T = 0.25G + 0.20I + 0.25A + 0.30C)."""
from __future__ import annotations

import io
import math

from PIL import Image, ImageDraw

from app.services.evidence_trust import (
    calculate_evidence_trust,
    compute_ai_confidence,
    compute_gps_reliability,
    compute_image_quality,
    compute_independent_corroboration,
)


def _sharp_photo() -> bytes:
    im = Image.new("RGB", (640, 480), (140, 140, 140))
    draw = ImageDraw.Draw(im)
    for x in range(20, 620, 40):
        draw.rectangle([x, 50, x + 20, 420], fill=(40, 40, 40))
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=95)
    return buf.getvalue()


def _flat_blurry_photo() -> bytes:
    im = Image.new("RGB", (80, 60), (20, 20, 20))
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=40)
    return buf.getvalue()


def test_evidence_score_normalization_and_formula():
    res = calculate_evidence_trust(
        latitude=12.8705,
        longitude=74.8660,
        gps_accuracy_m=5.0,
        distance_to_asset_m=4.0,
        match_radius_m=30.0,
        image_bytes=_sharp_photo(),
        classification_confidence=0.88,
        predicted_category="pothole",
        reported_category="pothole",
        is_ai_fallback=False,
        severity_score=0.8,
        supporting_reports=[
            {"reporter_ref": "r1", "phash": "aaaa1111bbbb2222", "is_duplicate": False},
            {"reporter_ref": "r2", "phash": "cccc3333dddd4444", "is_duplicate": False},
        ],
        current_reporter_ref="r3",
        current_phash="eeee5555ffff6666",
    )
    assert 0.0 <= res.trust_score <= 1.0
    expected = (
        0.25 * res.G_gps_reliability
        + 0.20 * res.I_image_quality
        + 0.25 * res.A_ai_confidence
        + 0.30 * res.C_independent_corroboration
    )
    assert math.isclose(res.trust_score, expected, abs_tol=1e-3)


def test_gps_reliability_calculation():
    high, _ = compute_gps_reliability(latitude=12.87, longitude=74.86, gps_accuracy_m=5.0, distance_to_asset_m=5.0, match_radius_m=30.0)
    low, _ = compute_gps_reliability(latitude=12.87, longitude=74.86, gps_accuracy_m=120.0, distance_to_asset_m=80.0, match_radius_m=30.0)
    invalid, _ = compute_gps_reliability(latitude=0.0, longitude=0.0, gps_accuracy_m=5.0, distance_to_asset_m=0.0)
    assert high > 0.9
    assert low < 0.2
    assert invalid == 0.0


def test_image_quality_evaluation():
    sharp_score, _ = compute_image_quality(_sharp_photo())
    blurry_score, _ = compute_image_quality(_flat_blurry_photo())
    corrupted_score, info = compute_image_quality(b"invalid-bytes")
    assert sharp_score > blurry_score
    assert corrupted_score == 0.0
    assert info["valid"] is False


def test_independent_corroboration_deduplicates_reporter_and_photo():
    c_indep, info1 = compute_independent_corroboration(
        supporting_reports=[
            {"reporter_ref": "u1", "phash": "1111", "is_duplicate": False},
            {"reporter_ref": "u2", "phash": "2222", "is_duplicate": False},
            {"reporter_ref": "u2", "phash": "3333", "is_duplicate": False},  # same reporter repeat
            {"reporter_ref": "u3", "phash": "1111", "is_duplicate": False},  # duplicate photo hash
        ],
        current_reporter_ref="u4",
        current_phash="4444",
    )
    assert info1["independent_count"] == 2
    assert info1["discounted_same_reporter"] == 1
    assert info1["discounted_duplicate_photo"] == 1
    assert 0.0 < c_indep < 1.0


def test_missing_evidence_and_ai_uncertainty_handling():
    a_fallback, _ = compute_ai_confidence(
        classification_confidence=0.95,
        predicted_category="pothole",
        reported_category="pothole",
        is_fallback=True,
    )
    assert a_fallback <= 0.45

    res = calculate_evidence_trust(
        latitude=12.87,
        longitude=74.86,
        gps_accuracy_m=None,
        distance_to_asset_m=None,
        image_bytes=None,
        classification_confidence=0.35,
        is_ai_fallback=True,
        supporting_reports=[],
    )
    assert "gps_accuracy" in res.missing_evidence
    assert "photograph" in res.missing_evidence
    assert "pretrained_ai_verification" in res.missing_evidence
    assert "independent_corroboration" in res.missing_evidence
    assert res.trust_score < 0.35
