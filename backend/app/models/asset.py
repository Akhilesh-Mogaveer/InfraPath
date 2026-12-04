"""InfrastructureAsset ORM model."""
from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UTCDateTime, utc_now

if TYPE_CHECKING:
    from app.models.maintenance_case import MaintenanceCase
    from app.models.report import CitizenReport
    from app.models.ward import Ward


class InfrastructureAsset(Base):
    __tablename__ = "infrastructure_assets"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    asset_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    ward_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("wards.id", ondelete="SET NULL"), index=True)
    infrastructure_condition: Mapped[float] = mapped_column(Float, nullable=False, default=50.0)
    asset_status: Mapped[str] = mapped_column(String(32), nullable=False, default="ACTIVE", index=True)
    is_provisional: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    geometry_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    props_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)

    ward: Mapped[Ward | None] = relationship(back_populates="assets")
    reports: Mapped[list[CitizenReport]] = relationship(back_populates="asset")
    cases: Mapped[list[MaintenanceCase]] = relationship(back_populates="asset")

    __table_args__ = (
        Index("ix_asset_type_ward", "asset_type", "ward_id"),
        Index("ix_asset_lat_lon", "latitude", "longitude"),
    )
