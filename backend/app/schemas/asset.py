"""Pydantic schemas for Geospatial Asset Matching."""
from __future__ import annotations

from pydantic import BaseModel, Field


class AssetMatchRequest(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    infrastructure_type: str | None = Field(default=None, max_length=32)
    issue_category: str | None = Field(default=None, max_length=48)
    gps_accuracy_m: float | None = Field(default=None, ge=0.0, le=10000.0)
    max_candidates: int = Field(default=5, ge=1, le=20)


class AssetCandidateOut(BaseModel):
    asset_id: str
    asset_type: str
    latitude: float
    longitude: float
    ward_id: str | None
    infrastructure_condition: float
    asset_status: str
    distance_m: float
    confidence: float


class AssetMatchResponse(BaseModel):
    matched_asset_id: str | None
    distance_m: float | None
    match_confidence: float
    matching_status: str
    radius_used_m: float
    infrastructure_type: str
    should_create_provisional: bool
    candidate_assets: list[AssetCandidateOut]
    explanation: str
