"""Pydantic schemas for Module B Silent Ward Detector & F3 Equity Adjustment."""
from __future__ import annotations

from pydantic import BaseModel, Field, model_validator


class F3AssetInput(BaseModel):
    asset_id: str
    ward_id: str | None = None
    zone: str | None = None
    ward_name: str | None = None
    zone_name: str | None = None
    asset_type: str | None = None
    type: str | None = None
    infrastructure_condition: float | None = None
    condition: float | None = None
    risk_score: float | None = Field(default=None, ge=0.0)
    priority: float | None = Field(default=None, ge=0.0)
    complaint_count: int | None = Field(default=None, ge=0)
    reports: int | None = Field(default=None, ge=0)
    asset_count: int | None = Field(default=None, ge=1)
    population: int | None = Field(default=None, ge=0)
    area_km2: float | None = Field(default=None, ge=0.0)
    exposure: float | None = Field(default=None, ge=0.0)

    @model_validator(mode="after")
    def _ensure_ward_id(self) -> "F3AssetInput":
        if not (self.ward_id or self.zone):
            raise ValueError("Either 'ward_id' or 'zone' must be provided")
        return self


class EquityAdjustmentRequest(BaseModel):
    records: list[F3AssetInput] = Field(default_factory=list)
    equity_weight: float | None = Field(default=None, ge=0.0, le=3.0)
    equity_max_factor: float | None = Field(default=None, ge=1.0, le=2.0)
    silent_gap_threshold_pct: float | None = Field(default=None, ge=5.0, le=90.0)


class WardEquityAnalysisOut(BaseModel):
    ward_id: str
    ward_name: str
    total_assets: int
    average_risk_score: float
    high_risk_asset_count: int
    total_complaint_count: int
    complaints_per_asset: float
    complaints_per_100_assets: float
    normalized_complaint_rate: float
    risk_percentile: float
    complaint_percentile: float
    silent_ward_gap: float
    classification: str
    inspection_recommendation: str
    explanation: str
    population: int | None = None
    area_km2: float | None = None
    avg_exposure: float | None = None
    has_sufficient_data: bool = True


class EquityAdjustmentOut(BaseModel):
    ward_id: str
    ward_name: str
    risk_percentile: float
    complaint_percentile: float
    silent_ward_gap: float
    classification: str
    inspection_recommendation: str
    equity_adjustment_factor: float
    original_average_risk_score: float
    adjusted_risk_preview: float
    explanation: str


class WardEquitySummaryResponse(BaseModel):
    total_wards_analysed: int
    potential_silent_wards_count: int
    monitor_wards_count: int
    insufficient_data_count: int
    data_source: str = "synthetic_demo_seed"
    is_synthetic_demo: bool = True
    formula: str = "SilentWardGap = RiskPercentile - ComplaintPercentile"
    disclaimer: str = (
        "Classifications identify potential under-reporting signals requiring field verification; "
        "original F3 risk scores are never overwritten. Demo zones use synthetic condition and complaint layers."
    )
    wards: list[WardEquityAnalysisOut]


class EquityAdjustmentResponse(BaseModel):
    source: str
    original_scores_preserved: bool = True
    adjustments: list[EquityAdjustmentOut]
