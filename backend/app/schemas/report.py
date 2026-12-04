"""Pydantic schemas for Citizen Reports and Duplicate Detection."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ReportCreateJSON(BaseModel):
    report_id: str | None = Field(default=None, max_length=32)
    reporter_ref: str = Field(default="anon", max_length=64)
    infrastructure_type: str | None = Field(default=None, max_length=32)
    issue_category: str = Field(..., min_length=2, max_length=48)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    gps_accuracy_m: float | None = Field(default=None, ge=0.0, le=10000.0)
    description: str = Field(default="", max_length=1000)
    submitted_at: datetime | None = None


class ReportSummaryOut(BaseModel):
    id: str
    case_id: str | None
    asset_id: str | None
    ward_id: str | None
    reporter_ref: str
    infrastructure_type: str
    issue_category: str
    latitude: float
    longitude: float
    gps_accuracy_m: float | None
    photo_url: str | None
    phash: str | None
    description: str
    ai_predicted_category: str
    ai_confidence: float
    ai_severity: float
    ai_model_name: str
    ai_verification_status: str
    matching_status: str
    match_distance_m: float | None
    match_confidence: float
    is_duplicate: bool
    duplicate_of_id: str | None
    duplicate_reason: str | None
    evidence_trust_score: float
    submitted_at: datetime


class ReportListOut(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[ReportSummaryOut]


class DuplicateDetectRequest(BaseModel):
    report_id: str | None = None
    asset_id: str | None = None
    issue_category: str = Field(..., min_length=2, max_length=48)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    reporter_ref: str = Field(default="anon", max_length=64)
    description: str = Field(default="", max_length=1000)
    phash: str | None = Field(default=None, max_length=32)
    submitted_at: datetime | None = None


class DuplicateCandidateOut(BaseModel):
    report_id: str
    is_duplicate: bool
    duplicate_type: str
    combined_similarity: float
    signals: dict[str, Any]
    explanation: str


class DuplicateDetectResponse(BaseModel):
    is_duplicate: bool
    duplicate_type: str
    matched_report_id: str | None
    similarity_score: float
    signals: dict[str, Any]
    candidates: list[DuplicateCandidateOut]
    explanation: str
