"""MaintenanceCase and CaseEvidence ORM models."""
from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UTCDateTime, utc_now

if TYPE_CHECKING:
    from app.models.asset import InfrastructureAsset
    from app.models.report import CitizenReport
    from app.models.ward import Ward


class MaintenanceCase(Base):
    __tablename__ = "maintenance_cases"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    asset_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("infrastructure_assets.id", ondelete="SET NULL"), index=True
    )
    ward_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("wards.id", ondelete="SET NULL"), index=True
    )
    issue_category: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    number_of_reports: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    independent_report_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duplicate_report_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    evidence_trust_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    ai_severity: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    asset_matching_status: Mapped[str] = mapped_column(String(32), nullable=False, default="NEEDS_VERIFICATION")
    verification_status: Mapped[str] = mapped_column(String(32), nullable=False, default="PENDING_VERIFICATION")
    maintenance_status: Mapped[str] = mapped_column(String(32), nullable=False, default="OPEN", index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False, index=True)

    asset: Mapped[InfrastructureAsset | None] = relationship(back_populates="cases")
    ward: Mapped[Ward | None] = relationship(back_populates="cases")
    reports: Mapped[list[CitizenReport]] = relationship(back_populates="case")
    evidences: Mapped[list[CaseEvidence]] = relationship(back_populates="case", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_case_asset_category", "asset_id", "issue_category"),
        Index("ix_case_ward_status", "ward_id", "maintenance_status"),
    )


class CaseEvidence(Base):
    __tablename__ = "case_evidence"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    case_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("maintenance_cases.id", ondelete="CASCADE"), index=True
    )
    report_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("citizen_reports.id", ondelete="CASCADE"), unique=True, index=True
    )
    asset_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("infrastructure_assets.id", ondelete="SET NULL"), index=True
    )
    gps_reliability: Mapped[float] = mapped_column(Float, nullable=False)
    image_quality: Mapped[float] = mapped_column(Float, nullable=False)
    ai_confidence: Mapped[float] = mapped_column(Float, nullable=False)
    independent_corroboration: Mapped[float] = mapped_column(Float, nullable=False)
    evidence_trust_score: Mapped[float] = mapped_column(Float, nullable=False)
    is_duplicate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    duplicate_similarity: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    duplicate_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    missing_evidence_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    breakdown_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)

    case: Mapped[MaintenanceCase] = relationship(back_populates="evidences")
    report: Mapped[CitizenReport] = relationship(back_populates="evidence")
