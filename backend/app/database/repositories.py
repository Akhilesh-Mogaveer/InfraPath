"""Transactional repository operations for Member 1 ORM entities."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Iterable

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.models.asset import InfrastructureAsset
from app.models.maintenance_case import CaseEvidence, MaintenanceCase
from app.models.report import CitizenReport
from app.models.ward import Ward, WardEquityAnalysis


def _aware(dt: datetime | None) -> datetime | None:
    if dt is not None and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


class Member1Repository:
    """Clean CRUD & query methods operating within a SQLAlchemy Session."""

    def __init__(self, session: Session):
        self.session = session

    # ------------------------------------------------------------------ Wards
    def upsert_ward(self, ward: Ward) -> Ward:
        existing = self.session.get(Ward, ward.id)
        if existing is None:
            self.session.add(ward)
            return ward
        existing.name = ward.name
        if ward.area_km2 is not None:
            existing.area_km2 = ward.area_km2
        if ward.population is not None:
            existing.population = ward.population
        if ward.exposure_index is not None:
            existing.exposure_index = ward.exposure_index
        return existing

    def list_wards(self) -> list[Ward]:
        return list(self.session.scalars(select(Ward).order_by(Ward.id)))

    # ------------------------------------------------------------------ Assets
    def upsert_asset(self, asset: InfrastructureAsset) -> InfrastructureAsset:
        existing = self.session.get(InfrastructureAsset, asset.id)
        if existing is None:
            self.session.add(asset)
            return asset
        existing.asset_type = asset.asset_type
        existing.latitude = asset.latitude
        existing.longitude = asset.longitude
        existing.ward_id = asset.ward_id
        existing.infrastructure_condition = asset.infrastructure_condition
        existing.asset_status = asset.asset_status
        existing.is_provisional = asset.is_provisional
        if asset.geometry_json is not None:
            existing.geometry_json = asset.geometry_json
        if asset.props_json is not None:
            existing.props_json = asset.props_json
        return existing

    def get_asset(self, asset_id: str) -> InfrastructureAsset | None:
        return self.session.get(InfrastructureAsset, asset_id)

    def list_assets(self, asset_type: str | None = None, ward_id: str | None = None) -> list[InfrastructureAsset]:
        stmt = select(InfrastructureAsset)
        if asset_type:
            stmt = stmt.where(InfrastructureAsset.asset_type == asset_type)
        if ward_id:
            stmt = stmt.where(InfrastructureAsset.ward_id == ward_id)
        return list(self.session.scalars(stmt.order_by(InfrastructureAsset.id)))

    # ------------------------------------------------------------------ Reports
    def add_report(self, report: CitizenReport) -> CitizenReport:
        self.session.add(report)
        self.session.flush()
        return report

    def get_report(self, report_id: str) -> CitizenReport | None:
        return self.session.get(CitizenReport, report_id)

    def list_reports(
        self,
        *,
        asset_id: str | None = None,
        ward_id: str | None = None,
        case_id: str | None = None,
        issue_category: str | None = None,
        duplicate_only: bool = False,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[CitizenReport], int]:
        stmt = select(CitizenReport)
        count_stmt = select(func.count()).select_from(CitizenReport)
        if asset_id:
            stmt = stmt.where(CitizenReport.asset_id == asset_id)
            count_stmt = count_stmt.where(CitizenReport.asset_id == asset_id)
        if ward_id:
            stmt = stmt.where(CitizenReport.ward_id == ward_id)
            count_stmt = count_stmt.where(CitizenReport.ward_id == ward_id)
        if case_id:
            stmt = stmt.where(CitizenReport.case_id == case_id)
            count_stmt = count_stmt.where(CitizenReport.case_id == case_id)
        if issue_category:
            stmt = stmt.where(CitizenReport.issue_category == issue_category)
            count_stmt = count_stmt.where(CitizenReport.issue_category == issue_category)
        if duplicate_only:
            stmt = stmt.where(CitizenReport.is_duplicate.is_(True))
            count_stmt = count_stmt.where(CitizenReport.is_duplicate.is_(True))
        total = int(self.session.scalar(count_stmt) or 0)
        items = list(
            self.session.scalars(
                stmt.order_by(desc(CitizenReport.submitted_at)).offset(offset).limit(limit)
            )
        )
        return items, total

    def next_report_id(self, prefix: str = "RP-") -> str:
        n = int(self.session.scalar(select(func.count()).select_from(CitizenReport)) or 0) + 1
        while self.session.get(CitizenReport, f"{prefix}{n:05d}") is not None:
            n += 1
        return f"{prefix}{n:05d}"

    # ------------------------------------------------------------------ Cases & Evidence
    def find_open_case(self, asset_id: str, issue_category: str, since: datetime) -> MaintenanceCase | None:
        stmt = (
            select(MaintenanceCase)
            .where(MaintenanceCase.asset_id == asset_id)
            .where(MaintenanceCase.issue_category == issue_category)
            .where(MaintenanceCase.maintenance_status.notin_(("CLOSED", "RESOLVED")))
            .order_by(desc(MaintenanceCase.updated_at))
        )
        for case in self.session.scalars(stmt):
            upd = _aware(case.updated_at)
            if upd is not None and upd >= _aware(since):
                return case
        return None

    def next_case_id(self, prefix: str = "C-") -> str:
        n = int(self.session.scalar(select(func.count()).select_from(MaintenanceCase)) or 0) + 1
        while self.session.get(MaintenanceCase, f"{prefix}{n:04d}") is not None:
            n += 1
        return f"{prefix}{n:04d}"

    def get_case(self, case_id: str) -> MaintenanceCase | None:
        return self.session.get(MaintenanceCase, case_id)

    def list_cases(
        self,
        *,
        ward_id: str | None = None,
        asset_id: str | None = None,
        issue_category: str | None = None,
        verification_status: str | None = None,
        maintenance_status: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[MaintenanceCase], int]:
        stmt = select(MaintenanceCase)
        count_stmt = select(func.count()).select_from(MaintenanceCase)
        for col, val in (
            (MaintenanceCase.ward_id, ward_id),
            (MaintenanceCase.asset_id, asset_id),
            (MaintenanceCase.issue_category, issue_category),
            (MaintenanceCase.verification_status, verification_status),
            (MaintenanceCase.maintenance_status, maintenance_status),
        ):
            if val:
                stmt = stmt.where(col == val)
                count_stmt = count_stmt.where(col == val)
        total = int(self.session.scalar(count_stmt) or 0)
        items = list(
            self.session.scalars(
                stmt.order_by(desc(MaintenanceCase.evidence_trust_score), desc(MaintenanceCase.updated_at))
                .offset(offset)
                .limit(limit)
            )
        )
        return items, total

    def add_evidence(self, ev: CaseEvidence) -> CaseEvidence:
        self.session.add(ev)
        self.session.flush()
        return ev

    def list_case_evidence(self, case_id: str) -> list[CaseEvidence]:
        stmt = select(CaseEvidence).where(CaseEvidence.case_id == case_id).order_by(CaseEvidence.id)
        return list(self.session.scalars(stmt))

    # ------------------------------------------------------------------ Ward Equity
    def save_ward_analyses(self, analyses: Iterable[WardEquityAnalysis]) -> list[WardEquityAnalysis]:
        saved: list[WardEquityAnalysis] = []
        for item in analyses:
            self.session.add(item)
            saved.append(item)
        self.session.flush()
        return saved
