"""Tests for Module A-F Consolidated Maintenance Case Management & ORM Relationships."""
from __future__ import annotations

import io
from pathlib import Path

from PIL import Image

from app.config import Settings
from app.database.connection import DatabaseManager
from app.database.repositories import Member1Repository
from app.models.asset import InfrastructureAsset
from app.models.ward import Ward
from app.services.report_ingestion import ReportIngestionService


def _img(pattern: str, color=(120, 120, 120)) -> bytes:
    from PIL import ImageDraw

    im = Image.new("RGB", (256, 256), color)
    d = ImageDraw.Draw(im)
    if pattern == "bars":
        for x in range(10, 240, 30):
            d.rectangle([x, 20, x + 15, 230], fill=(30, 30, 30))
    else:
        d.ellipse([40, 40, 210, 210], fill=(220, 180, 40))
    buf = io.BytesIO()
    im.save(buf, format="JPEG")
    return buf.getvalue()


def test_case_creation_multiple_reports_and_separate_issues(tmp_path: Path):
    db_url = f"sqlite:///{(tmp_path / 'cases.db').as_posix()}"
    db = DatabaseManager(db_url)
    db.create_tables()
    settings = Settings(database_url=db_url, upload_dir=tmp_path / "uploads")

    with db.session_scope() as s:
        repo = Member1Repository(s)
        repo.upsert_ward(Ward(id="W-1", name="Ward One", area_km2=1.5, population=10000))
        repo.upsert_asset(
            InfrastructureAsset(
                id="R-10",
                asset_type="road",
                latitude=12.8800,
                longitude=74.8500,
                ward_id="W-1",
                infrastructure_condition=30.0,
                asset_status="ACTIVE",
            )
        )

    svc = ReportIngestionService(db_manager=db, settings=settings)

    # Report 1 & 2: Pothole on R-10 -> consolidated into one case
    r1 = svc.ingest(
        latitude=12.88002,
        longitude=74.85002,
        issue_category="pothole",
        gps_accuracy_m=8.0,
        description="Big pothole at turn",
        reporter_ref="rep-1",
        photo_bytes=_img("bars", (80, 80, 80)),
    )
    r2 = svc.ingest(
        latitude=12.88004,
        longitude=74.85003,
        issue_category="pothole",
        gps_accuracy_m=9.0,
        description="Damaged asphalt crater",
        reporter_ref="rep-2",
        photo_bytes=_img("circle", (180, 140, 100)),
    )
    assert r1.case_update.case.id == r2.case_update.case.id
    assert r2.case_update.joined_existing is True
    assert r2.case_update.case.number_of_reports == 2
    assert set(r2.case_update.linked_report_ids) == {r1.report.id, r2.report.id}

    # Report 3: Different issue ("road_crack") on the SAME asset R-10 -> must create separate case!
    r3 = svc.ingest(
        latitude=12.88003,
        longitude=74.85001,
        issue_category="road_crack",
        gps_accuracy_m=8.0,
        description="Long crack along edge",
        reporter_ref="rep-3",
    )
    assert r3.case_update.case.id != r1.case_update.case.id

    # Verify ORM relationships (Ward -> Assets -> Cases -> Reports & Evidence)
    with db.session_scope() as s:
        repo = Member1Repository(s)
        asset = repo.get_asset("R-10")
        assert asset is not None
        assert len(asset.cases) == 2
        assert len(asset.reports) == 3
        pothole_case = repo.get_case(r1.case_update.case.id)
        assert pothole_case is not None
        assert len(pothole_case.reports) == 2
        assert len(pothole_case.evidences) == 2
