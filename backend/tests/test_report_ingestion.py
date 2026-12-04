"""Tests for Member 1 Citizen Report Ingestion (validation, safe image storage, preservation)."""
from __future__ import annotations

import io
import math
from pathlib import Path

import pytest
from PIL import Image

from app.config import MatchingConfig, Settings
from app.database.connection import DatabaseManager
from app.database.repositories import Member1Repository
from app.models.asset import InfrastructureAsset
from app.models.ward import Ward
from app.services.asset_resolver import AssetResolverService
from app.services.report_ingestion import ReportIngestionService


def _make_jpeg(size=(320, 240), color=(110, 120, 130)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG")
    return buf.getvalue()


@pytest.fixture()
def m1_env(tmp_path: Path):
    db_url = f"sqlite:///{(tmp_path / 'm1_ingest.db').as_posix()}"
    db = DatabaseManager(db_url)
    db.create_tables()
    settings = Settings(database_url=db_url, upload_dir=tmp_path / "uploads", max_upload_bytes=1024 * 1024)
    with db.session_scope() as s:
        repo = Member1Repository(s)
        repo.upsert_ward(Ward(id="W-1", name="Test Ward", area_km2=2.0, population=15000))
        repo.upsert_asset(
            InfrastructureAsset(
                id="R-100",
                asset_type="road",
                latitude=12.8700,
                longitude=74.8650,
                ward_id="W-1",
                infrastructure_condition=35.0,
                asset_status="ACTIVE",
            )
        )
    svc = ReportIngestionService(db_manager=db, settings=settings)
    return svc, db, settings


def test_valid_citizen_report_submission_and_safe_storage(m1_env):
    svc, db, settings = m1_env
    res = svc.ingest(
        latitude=12.87005,
        longitude=74.86504,
        issue_category="pothole",
        infrastructure_type="road",
        gps_accuracy_m=7.5,
        description="<script>alert(1)</script> Deep pothole near junction",
        reporter_ref="citizen-001",
        photo_bytes=_make_jpeg(),
        photo_filename="../../evil/path.jpg",
        ward_lookup_fn=lambda _lat, _lon: "W-1",
    )
    assert res.report.id.startswith("RP-")
    assert res.report.asset_id == "R-100"
    assert res.report.matching_status == "CONFIRMED"
    assert "<script>" not in res.report.description
    assert res.report.photo_path is not None
    stored_file = settings.upload_dir / res.report.photo_path
    assert stored_file.exists()

    with db.session_scope() as s:
        saved = Member1Repository(s).get_report(res.report.id)
        assert saved is not None
        assert saved.case_id == res.case_update.case.id


@pytest.mark.parametrize(
    "lat,lon",
    [
        (95.0, 74.86),
        (-91.0, 74.86),
        (12.87, 185.0),
        (0.0, 0.0),
        (math.nan, 74.86),
    ],
)
def test_invalid_gps_coordinates_rejected(m1_env, lat, lon):
    svc, _, _ = m1_env
    with pytest.raises(ValueError):
        svc.ingest(
            latitude=lat,
            longitude=lon,
            issue_category="pothole",
            gps_accuracy_m=10.0,
        )


def test_corrupted_and_oversized_images_rejected(m1_env):
    svc, _, _ = m1_env
    with pytest.raises(ValueError, match="Invalid or corrupted"):
        svc.ingest(
            latitude=12.87005,
            longitude=74.86504,
            issue_category="pothole",
            photo_bytes=b"not-a-real-image-file",
            photo_filename="fake.jpg",
        )
    with pytest.raises(ValueError, match="maximum allowed size"):
        svc.ingest(
            latitude=12.87005,
            longitude=74.86504,
            issue_category="pothole",
            photo_bytes=b"x" * (2 * 1024 * 1024),
            photo_filename="huge.jpg",
        )


def test_original_reports_always_preserved(m1_env):
    svc, db, _ = m1_env
    photo = _make_jpeg()
    r1 = svc.ingest(
        latitude=12.87005,
        longitude=74.86504,
        issue_category="pothole",
        gps_accuracy_m=6.0,
        description="Large pothole on lane",
        reporter_ref="citizen-dup",
        photo_bytes=photo,
    )
    r2 = svc.ingest(
        latitude=12.87005,
        longitude=74.86504,
        issue_category="pothole",
        gps_accuracy_m=6.0,
        description="Large pothole on lane",
        reporter_ref="citizen-dup",
        photo_bytes=photo,
    )
    assert r2.duplicate.is_duplicate is True
    with db.session_scope() as s:
        reports, total = Member1Repository(s).list_reports(asset_id="R-100")
        assert total == 2
        assert {r.id for r in reports} == {r1.report.id, r2.report.id}
