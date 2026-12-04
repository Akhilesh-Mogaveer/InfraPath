"""Module B-E: Configurable Equity Adjustment output for Member 2's F3 Risk Engine."""
from __future__ import annotations

from dataclasses import dataclass

from app.config import SilentWardConfig, get_settings
from app.services.silent_ward_detector import WardAnalysisResult


@dataclass(frozen=True)
class EquityAdjustmentResult:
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


class EquityAdjustmentService:
    """Produces configurable equity adjustment factors without ever mutating original F3 scores."""

    def __init__(self, config: SilentWardConfig | None = None):
        self.config = config or get_settings().silent_ward

    def compute_adjustments(self, analyses: list[WardAnalysisResult]) -> list[EquityAdjustmentResult]:
        out: list[EquityAdjustmentResult] = []
        for w in analyses:
            if not w.has_sufficient_data or w.silent_ward_gap <= 0.0:
                factor = 1.0
                reason = (
                    "No upward equity adjustment applied (insufficient data)."
                    if not w.has_sufficient_data
                    else f"No upward equity adjustment applied (SilentWardGap={w.silent_ward_gap:+.1f} <= 0)."
                )
            else:
                q_norm = max(0.0, min(1.0, w.silent_ward_gap / 100.0))
                raw_factor = 1.0 + self.config.equity_weight * q_norm
                factor = round(min(self.config.equity_max_factor, raw_factor), 4)
                reason = (
                    f"Equity adjustment factor {factor:.4f} derived from Q={q_norm:.2f} "
                    f"(weight={self.config.equity_weight}, cap={self.config.equity_max_factor}). "
                    "Original F3 risk score preserved unchanged."
                )

            out.append(
                EquityAdjustmentResult(
                    ward_id=w.ward_id,
                    ward_name=w.ward_name,
                    risk_percentile=w.risk_percentile,
                    complaint_percentile=w.complaint_percentile,
                    silent_ward_gap=w.silent_ward_gap,
                    classification=w.classification,
                    inspection_recommendation=w.inspection_recommendation,
                    equity_adjustment_factor=factor,
                    original_average_risk_score=w.average_risk_score,
                    adjusted_risk_preview=round(w.average_risk_score * factor, 3),
                    explanation=f"{w.explanation} {reason}",
                )
            )
        return out
