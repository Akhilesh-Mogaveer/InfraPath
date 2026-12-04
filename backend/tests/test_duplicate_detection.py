"""Tests for Module A-C Multi-Signal Duplicate Report Detection."""
from __future__ import annotations

import io
from datetime import datetime, timedelta, timezone

from PIL import Image, ImageDraw

from app.services.duplicate_detector import DuplicateDetectorService
from app.utils.image_processing import compute_color_edge_embedding, compute_dhash


def _pattern_image(bg=(80, 90, 100), box_color=(20, 20, 20)) -> bytes:
    im = Image.new("RGB", (200, 200), bg)
    draw = ImageDraw.Draw(im)
    draw.rectangle([40, 40, 150, 150], fill=box_color)
    buf = io.BytesIO()
    im.save(buf, format="JPEG")
    return buf.getvalue()


def test_duplicate_report_identification_by_image_and_signals():
    detector = DuplicateDetectorService()
    t0 = datetime(2026, 12, 3, 10, 0, tzinfo=timezone.utc)
    img = _pattern_image()
    ph = compute_dhash(img)
    emb = compute_color_edge_embedding(img)

    existing = [
        {
            "id": "RP-00001",
            "asset_id": "D-14",
            "issue_category": "drain_blockage",
            "latitude": 12.8705,
            "longitude": 74.8660,
            "submitted_at": t0,
            "reporter_ref": "citizen-A",
            "phash": ph,
            "image_embedding": emb,
            "description": "Drain choked with plastic and silt near Pumpwell",
            "is_duplicate": False,
        }
    ]

    res = detector.evaluate(
        asset_id="D-14",
        issue_category="drain_blockage",
        latitude=12.87051,
        longitude=74.86601,
        submitted_at=t0 + timedelta(minutes=25),
        reporter_ref="citizen-B",
        phash=ph,
        image_embedding=emb,
        description="Drain choked with plastic and silt near Pumpwell",
        existing_reports=existing,
    )
    assert res.is_duplicate is True
    assert res.duplicate_type == "exact_photo_duplicate"
    assert res.matched_report_id == "RP-00001"
    assert res.signals["image_similarity"] >= 0.9


def test_different_issues_on_same_asset_remain_separate():
    detector = DuplicateDetectorService()
    t0 = datetime(2026, 12, 3, 10, 0, tzinfo=timezone.utc)
    img = _pattern_image()
    ph = compute_dhash(img)

    existing = [
        {
            "id": "RP-00001",
            "asset_id": "R-10",
            "issue_category": "pothole",
            "latitude": 12.8705,
            "longitude": 74.8660,
            "submitted_at": t0,
            "reporter_ref": "citizen-A",
            "phash": ph,
            "description": "Deep pothole in center lane",
            "is_duplicate": False,
        }
    ]
    res = detector.evaluate(
        asset_id="R-10",
        issue_category="road_crack",
        latitude=12.8705,
        longitude=74.8660,
        submitted_at=t0 + timedelta(minutes=10),
        reporter_ref="citizen-A",
        phash=ph,
        description="Deep pothole in center lane",
        existing_reports=existing,
    )
    assert res.is_duplicate is False
    assert res.duplicate_type == "distinct"


def test_distinct_corroborating_report_is_not_marked_duplicate():
    detector = DuplicateDetectorService()
    t0 = datetime(2026, 12, 3, 10, 0, tzinfo=timezone.utc)
    img1 = _pattern_image((50, 80, 110), (15, 15, 15))
    im2 = Image.new("RGB", (200, 200), (220, 210, 190))
    d2 = ImageDraw.Draw(im2)
    d2.line([(10, 180), (180, 20)], fill=(30, 30, 30), width=12)
    buf2 = io.BytesIO()
    im2.save(buf2, format="JPEG")
    img2 = buf2.getvalue()

    existing = [
        {
            "id": "RP-00001",
            "asset_id": "D-14",
            "issue_category": "drain_blockage",
            "latitude": 12.8705,
            "longitude": 74.8660,
            "submitted_at": t0,
            "reporter_ref": "citizen-A",
            "phash": compute_dhash(img1),
            "image_embedding": compute_color_edge_embedding(img1),
            "description": "Water backing up from storm drain mouth",
            "is_duplicate": False,
        }
    ]
    res = detector.evaluate(
        asset_id="D-14",
        issue_category="drain_blockage",
        latitude=12.8706,
        longitude=74.8661,
        submitted_at=t0 + timedelta(hours=5),
        reporter_ref="citizen-B",
        phash=compute_dhash(img2),
        image_embedding=compute_color_edge_embedding(img2),
        description="Manhole grating completely clogged with leaves",
        existing_reports=existing,
    )
    assert res.is_duplicate is False
    assert res.duplicate_type == "distinct"
