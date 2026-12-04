"""Ward and WardEquityAnalysis ORM models."""
from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UTCDateTime, utc_now

if TYPE_CHECKING:
    from app.models.asset import InfrastructureAsset
    from app.models.maintenance_case import MaintenanceCase
    from app.models.report import CitizenReport


class Ward(Base):
    __tablename__ = "wards"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    area_km2: Mapped[float | None] = mapped_column(Float, nullable=True)
    population: Mapped[int | None] = mapped_column(Integer, nullable=True)
    exposure_index: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)

    assets: Mapped[list[InfrastructureAsset]] = relationship(back_populates="ward", cascade="all, delete-orphan")
    cases: Mapped[list[MaintenanceCase]] = relationship(back_populates="ward")
    reports: Mapped[list[CitizenReport]] = relationship(back_populates="ward")
    equity_analyses: Mapped[list[WardEquityAnalysis]] = relationship(
        back_populates="ward", cascade="all, delete-orphan"
    )


class WardEquityAnalysis(Base):
    __tablename__ = "ward_equity_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ward_id: Mapped[str] = mapped_column(String(32), ForeignKey("wards.id", ondelete="CASCADE"), index=True)
    total_assets: Mapped[int] = mapped_column(Integer, nullable=False)
    average_risk_score: Mapped[float] = mapped_column(Float, nullable=False)
    high_risk_asset_count: Mapped[int] = mapped_column(Integer, nullable=False)
    total_complaint_count: Mapped[int] = mapped_column(Integer, nullable=False)
    complaints_per_asset: Mapped[float] = mapped_column(Float, nullable=False)
    normalized_complaint_rate: Mapped[float] = mapped_column(Float, nullable=False)
    risk_percentile: Mapped[float] = mapped_column(Float, nullable=False)
    complaint_percentile: Mapped[float] = mapped_column(Float, nullable=False)
    silent_ward_gap: Mapped[float] = mapped_column(Float, nullable=False)
    classification: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    equity_adjustment_factor: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    inspection_recommendation: Mapped[str] = mapped_column(Text, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    analyzed_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False, index=True)

    ward: Mapped[Ward] = relationship(back_populates="equity_analyses")

    __table_args__ = (Index("ix_ward_equity_ward_time", "ward_id", "analyzed_at"),)
