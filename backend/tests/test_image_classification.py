"""Comprehensive tests for Module A-E Image Classification, OpenCV Quality, and Honest Fallback."""
from __future__ import annotations

import io
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFilter

from app.services.image_classifier import (
    DEFAULT_ONNX_WEIGHTS,
    ImageIntelligenceService,
    OnnxRoadDamageClassifier,
    OpenCVFallbackClassifier,
    YoloImageClassifier,
)


def _sample_image(kind: str, fmt: str = "JPEG") -> bytes:
    im = Image.new("RGB", (640, 480), (130, 130, 130))
    draw = ImageDraw.Draw(im)
    if kind == "road_damage":
        draw.ellipse([160, 140, 440, 340], fill=(35, 35, 35))
        draw.line([(80, 420), (560, 60)], fill=(25, 25, 25), width=8)
    elif kind == "drain_blockage":
        draw.rectangle([100, 180, 540, 380], fill=(45, 50, 40))
        for x in range(120, 520, 40):
            draw.line([(x, 180), (x + 20, 380)], fill=(180, 160, 90), width=6)
    elif kind == "broken_streetlight":
        im = Image.new("RGB", (640, 480), (35, 40, 55))
        draw = ImageDraw.Draw(im)
        draw.rectangle([300, 120, 330, 460], fill=(140, 140, 150))
        draw.line([(315, 120), (420, 150)], fill=(180, 180, 190), width=6)
    else:  # public infrastructure damage
        draw.rectangle([80, 80, 560, 420], fill=(170, 160, 145))
        draw.polygon([(220, 140), (340, 180), (290, 320), (200, 260)], fill=(50, 45, 40))
    buf = io.BytesIO()
    im.save(buf, format=fmt)
    return buf.getvalue()


def test_honest_fallback_without_pretrained_weights():
    svc = ImageIntelligenceService(weights_path="nonexistent_weights.pt")
    assert isinstance(svc.classifier, OpenCVFallbackClassifier)
    quality, res = svc.analyze(_sample_image("road_damage"), "pothole")
    assert quality.valid is True
    assert res.is_fallback is True
    assert res.predicted_category == "unclassified_requires_manual_review"
    assert res.verification_status == "MANUAL_VERIFICATION_REQUIRED"
    assert "fallback" in res.model_name.lower()
    assert 0.0 <= res.severity_score <= 1.0
    assert 0.0 < res.confidence <= 0.45
    assert res.preprocessing_metrics["reported_category"] == "pothole"


@pytest.mark.parametrize(
    "sample_kind,category",
    [
        ("road_damage", "pothole"),
        ("road_damage", "road_crack"),
        ("drain_blockage", "drain_blockage"),
        ("broken_streetlight", "streetlight_out"),
        ("public_building", "building_damage"),
        ("public_building", "water_leak"),
        ("public_building", "other_damage"),
    ],
)
def test_sample_infrastructure_categories(sample_kind, category):
    svc = ImageIntelligenceService(weights_path="nonexistent_weights.pt")
    quality, res = svc.analyze(_sample_image(sample_kind), category)
    assert quality.valid is True
    assert res.is_fallback is True
    assert res.verification_status == "MANUAL_VERIFICATION_REQUIRED"
    assert res.predicted_category == "unclassified_requires_manual_review"
    assert 0.05 <= res.confidence <= 0.45
    assert 0.15 <= res.severity_score <= 0.95


def test_onnx_road_damage_model_and_non_road_fallback():
    if not DEFAULT_ONNX_WEIGHTS.exists():
        pytest.skip("Optional ONNX weights not downloaded locally")
    svc = ImageIntelligenceService()
    assert isinstance(svc.classifier, OnnxRoadDamageClassifier)

    # Non-road category (drain_blockage) must honestly fall back to manual verification
    fixture = Path(__file__).resolve().parents[2] / "frontend" / "e2e" / "fixtures" / "blocked-drain.jpg"
    qd, resd = svc.analyze(fixture.read_bytes(), "drain_blockage")
    assert qd.valid is True
    assert resd.is_fallback is True
    assert resd.verification_status == "MANUAL_VERIFICATION_REQUIRED"
    assert resd.predicted_category == "unclassified_requires_manual_review"

    # Synthetic drawn road circle does not falsely trigger AI_VERIFIED
    qr, resr = svc.analyze(_sample_image("road_damage"), "pothole")
    assert qr.valid is True
    assert resr.is_fallback is False
    assert resr.verification_status in ("LOW_CONFIDENCE_REVIEW", "MANUAL_VERIFICATION_REQUIRED")


def test_repo_fixture_blocked_drain_photo():
    fixture = Path(__file__).resolve().parents[2] / "frontend" / "e2e" / "fixtures" / "blocked-drain.jpg"
    assert fixture.exists(), f"Missing fixture {fixture}"
    svc = ImageIntelligenceService(weights_path="nonexistent_weights.pt")
    quality, res = svc.analyze(fixture.read_bytes(), "drain_blockage")
    assert quality.valid is True
    assert quality.format_name == "JPEG"
    assert quality.width > 100 and quality.height > 100
    assert res.is_fallback is True
    assert res.verification_status == "MANUAL_VERIFICATION_REQUIRED"


def test_blurry_dark_and_overexposed_images_lower_quality_and_confidence():
    svc = ImageIntelligenceService(weights_path="nonexistent_weights.pt")
    sharp_bytes = _sample_image("road_damage")
    q_sharp, r_sharp = svc.analyze(sharp_bytes, "pothole")

    # Blurry low-res image
    im_blur = Image.open(io.BytesIO(sharp_bytes)).resize((120, 90)).filter(ImageFilter.GaussianBlur(radius=6))
    b_blur = io.BytesIO()
    im_blur.save(b_blur, format="JPEG")
    q_blur, r_blur = svc.analyze(b_blur.getvalue(), "pothole")
    assert "blurry_image" in q_blur.issues
    assert q_blur.quality_score < q_sharp.quality_score
    assert r_blur.confidence < r_sharp.confidence

    # Too dark image
    b_dark = io.BytesIO()
    Image.new("RGB", (320, 240), (10, 10, 10)).save(b_dark, format="JPEG")
    q_dark, _ = svc.analyze(b_dark.getvalue(), "pothole")
    assert "too_dark" in q_dark.issues

    # Overexposed image
    b_bright = io.BytesIO()
    Image.new("RGB", (320, 240), (250, 250, 250)).save(b_bright, format="JPEG")
    q_bright, _ = svc.analyze(b_bright.getvalue(), "pothole")
    assert "overexposed" in q_bright.issues


def test_missing_corrupted_and_unsupported_formats():
    svc = ImageIntelligenceService(weights_path="nonexistent_weights.pt")

    q_none, r_none = svc.analyze(None, "blocked_drains")
    assert q_none.valid is False
    assert r_none.confidence == 0.0
    assert r_none.predicted_category == "unverified_no_image"
    assert r_none.verification_status == "MANUAL_VERIFICATION_REQUIRED"

    q_corrupt, r_corrupt = svc.analyze(b"not-valid-image-bytes", "pothole")
    assert q_corrupt.valid is False
    assert "corrupted_or_invalid_image" in q_corrupt.issues
    assert r_corrupt.predicted_category == "unreadable_image"
    assert r_corrupt.confidence == 0.0

    # Unsupported GIF / BMP formats rejected cleanly
    gif_bytes = _sample_image("road_damage", fmt="GIF")
    q_gif, r_gif = svc.analyze(gif_bytes, "pothole")
    assert q_gif.valid is False
    assert "unsupported_format" in q_gif.issues
    assert r_gif.verification_status == "MANUAL_VERIFICATION_REQUIRED"


def test_uncertain_pretrained_model_triggers_human_review():
    """Verify YoloImageClassifier marks low-confidence or mismatched predictions for human review."""

    class _FakeBoxes:
        def __init__(self, conf_val: float, cls_val: int):
            import numpy as np

            class _ScalarArr:
                def __init__(self, v):
                    self._v = np.array([v], dtype=float)

                def max(self):
                    return float(self._v.max())

                def argmax(self):
                    return int(self._v.argmax())

                def __getitem__(self, idx):
                    return self._v[idx]

            self.conf = _ScalarArr(conf_val)
            self.cls = _ScalarArr(cls_val)
            self.xywhn = np.array([[0.5, 0.5, 0.3, 0.3]], dtype=float)

        def __len__(self):
            return 1

    cls_obj = object.__new__(YoloImageClassifier)
    cls_obj.name = "YOLOv8 (mock-test.pt)"
    cls_obj.fallback = OpenCVFallbackClassifier()

    # Low confidence (0.42 < 0.65) -> LOW_CONFIDENCE_REVIEW
    cls_obj.model = lambda _img, verbose=False: [SimpleNamespace(boxes=_FakeBoxes(0.42, 0), names={0: "pothole"})]
    low_res = cls_obj.classify(_sample_image("road_damage"), "pothole")
    assert low_res.is_fallback is False
    assert low_res.verification_status == "LOW_CONFIDENCE_REVIEW"

    # High confidence (0.85) matching category -> AI_VERIFIED
    cls_obj.model = lambda _img, verbose=False: [SimpleNamespace(boxes=_FakeBoxes(0.85, 0), names={0: "pothole"})]
    hi_res = cls_obj.classify(_sample_image("road_damage"), "pothole")
    assert hi_res.is_fallback is False
    assert hi_res.verification_status == "AI_VERIFIED"

    # High confidence (0.85) but mismatched category -> LOW_CONFIDENCE_REVIEW
    cls_obj.model = lambda _img, verbose=False: [SimpleNamespace(boxes=_FakeBoxes(0.85, 0), names={0: "drain_blockage"})]
    mismatch_res = cls_obj.classify(_sample_image("drain_blockage"), "pothole")
    assert mismatch_res.verification_status == "LOW_CONFIDENCE_REVIEW"


def test_api_rejects_invalid_unsupported_and_oversized_images():
    from app.main import app

    with TestClient(app) as client:
        d14 = client.get("/api/assets/D-14").json()
        lon, lat = d14["geometry"]["coordinates"][0]

        # 0-byte empty image -> 422
        r_empty = client.post(
            "/api/reports",
            data={"lat": str(lat), "lon": str(lon), "category": "drain_blockage"},
            files={"photo": ("empty.jpg", b"", "image/jpeg")},
        )
        assert r_empty.status_code == 422

        # Unsupported BMP image -> 422
        bmp_bytes = _sample_image("drain_blockage", fmt="BMP")
        r_bmp = client.post(
            "/api/reports",
            data={"lat": str(lat), "lon": str(lon), "category": "drain_blockage"},
            files={"photo": ("bad.bmp", bmp_bytes, "image/bmp")},
        )
        assert r_bmp.status_code == 422

        # Corrupted bytes -> 422
        r_corrupt = client.post(
            "/api/reports",
            data={"lat": str(lat), "lon": str(lon), "category": "drain_blockage"},
            files={"photo": ("bad.jpg", b"not-an-image", "image/jpeg")},
        )
        assert r_corrupt.status_code == 422

        # Oversized (> 12 MB) -> 413
        r_huge = client.post(
            "/api/reports",
            data={"lat": str(lat), "lon": str(lon), "category": "drain_blockage"},
            files={"photo": ("huge.jpg", b"x" * (12 * 1024 * 1024 + 64), "image/jpeg")},
        )
        assert r_huge.status_code == 413
