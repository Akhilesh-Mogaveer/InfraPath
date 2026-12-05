"""Pydantic schemas for Consolidated Maintenance Cases."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class MaintenanceCaseOut(BaseModel):
    case_id: str
    asset_id: str | None
    ward_id: str | None
    issue_category: str
    linked_report_ids: list[str]
    number_of_reports: int
    independent_report_count: int
    duplicate_report_count: int
    evidence_trust_score: float
    ai_severity: float
    asset_matching_status: str
    created_timestamp: datetime
    updated_timestamp: datetime
    verification_status: str
    maintenance_status: str


class MaintenanceCaseListOut(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[MaintenanceCaseOut]
