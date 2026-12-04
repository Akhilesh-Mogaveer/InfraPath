"""CitizenReport ORM model."""
from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UTCDateTime, utc_now

if TYPE_CHECKING:
    from app.models.asset import InfrastructureAsset
    from app.models.maintenance_case import CaseEvidence, MaintenanceCase
    from app.models.ward import Ward


class CitizenReport(Base):
    __tablename__ = "citizen_reports"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    case_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("maintenance_cases.id", ondelete="SET NULL"), index=True
    )
    asset_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("infrastructure_assets.id", ondelete="SET NULL"), index=True
    )
    ward_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("wards.id", ondelete="SET NULL"), index=True
    )
    reporter_ref: Mapped[str] = mapped_column(String(64), nullable=False, default="anon", index=True)
    infrastructure_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    issue_category: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    gps_accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    photo_path: Mapped[str | None] = mapped_column(String(256), nullable=True)
    phash: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    image_embedding_json: Mapped[list[float] | None] = mapped_column(JSON, nullable=True)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    ai_predicted_category: Mapped[str] = mapped_column(String(48), nullable=False, default="unknown")
    ai_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    ai_severity: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    ai_model_name: Mapped[str] = mapped_column(String(128), nullable=False, default="none")
    ai_verification_status: Mapped[str] = mapped_column(
        String(48), nullable=False, default="MANUAL_VERIFICATION_REQUIRED"
    )
    matching_status: Mapped[str] = mapped_column(String(32), nullable=False, default="NO_MATCH", index=True)
    match_distance_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    match_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    is_duplicate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    duplicate_of_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    duplicate_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence_trust_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    submitted_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)

    asset: Mapped[InfrastructureAsset | None] = relationship(back_populates="reports")
    case: Mapped[MaintenanceCase | None] = relationship(back_populates="reports")
    ward: Mapped[Ward | None] = relationship(back_populates="reports")
    evidence: Mapped[CaseEvidence | None] = relationship(
        back_populates="report", uselist=False, cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_report_lat_lon", "latitude", "longitude"),
        Index("ix_report_asset_cat_time", "asset_id", "issue_category", "submitted_at"),
    )
