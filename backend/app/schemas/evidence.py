"""Pydantic schemas for Evidence Trust breakdown."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel


class EvidenceTrustBreakdownOut(BaseModel):
    formula: str = "T = 0.25G + 0.20I + 0.25A + 0.30C"
    trust_score: float
    G_gps_reliability: float
    I_image_quality: float
    A_ai_confidence: float
    C_independent_corroboration: float
    weights: dict[str, float]
    missing_evidence: list[str]
    breakdown: dict[str, Any]
    explanation: str


class ReportEvidenceItemOut(BaseModel):
    report_id: str
    reporter_ref: str
    submitted_at: datetime
    gps_reliability: float
    image_quality: float
    ai_confidence: float
    independent_corroboration: float
    evidence_trust_score: float
    is_duplicate: bool
    duplicate_similarity: float
    duplicate_reason: str | None
    missing_evidence: list[str]
    breakdown: dict[str, Any]
    explanation: str


class CaseEvidenceResponse(BaseModel):
    case_id: str
    asset_id: str | None
    ward_id: str | None
    issue_category: str
    number_of_reports: int
    independent_report_count: int
    duplicate_report_count: int
    evidence_trust_score: float
    ai_severity: float
    asset_matching_status: str
    verification_status: str
    maintenance_status: str
    formula: str = "T = 0.25G + 0.20I + 0.25A + 0.30C"
    reports: list[ReportEvidenceItemOut]
