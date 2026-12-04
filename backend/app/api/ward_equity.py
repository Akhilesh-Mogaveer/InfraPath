"""Member 1 Module B (Silent Ward Detector & Equity Adjustment) API routes."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.config import SilentWardConfig
from app.integrations.f3_risk_engine import F3IntegrationAdapter
from app.schemas.ward import (
    EquityAdjustmentOut,
    EquityAdjustmentRequest,
    EquityAdjustmentResponse,
    WardEquityAnalysisOut,
    WardEquitySummaryResponse,
)

router = APIRouter(prefix="/api/wards", tags=["Member 1 - Ward Equity"])


def _get_engine():
    from app.main import E

    return E()


def _analysis_to_out(w) -> WardEquityAnalysisOut:
    return WardEquityAnalysisOut(
        ward_id=w.ward_id,
        ward_name=w.ward_name,
        total_assets=w.total_assets,
        average_risk_score=w.average_risk_score,
        high_risk_asset_count=w.high_risk_asset_count,
        total_complaint_count=w.total_complaint_count,
        complaints_per_asset=w.complaints_per_asset,
        complaints_per_100_assets=w.complaints_per_100_assets,
        normalized_complaint_rate=w.normalized_complaint_rate,
        risk_percentile=w.risk_percentile,
        complaint_percentile=w.complaint_percentile,
        silent_ward_gap=w.silent_ward_gap,
        classification=w.classification,
        inspection_recommendation=w.inspection_recommendation,
        explanation=w.explanation,
        population=w.population,
        area_km2=w.area_km2,
        avg_exposure=w.avg_exposure,
        has_sufficient_data=w.has_sufficient_data,
    )


@router.get("/equity-analysis", response_model=WardEquitySummaryResponse)
def get_ward_equity_analysis():
    """Run Silent Ward Detector across all wards using live F3 structural risk and complaint counts."""
    e = _get_engine()
    adapter = e.m1.f3_adapter
    records, wmeta = adapter.from_engine(e)
    analyses, _ = adapter.run_analysis(records, ward_metadata=wmeta)

    return WardEquitySummaryResponse(
        total_wards_analysed=len(analyses),
        potential_silent_wards_count=sum(1 for w in analyses if w.classification == "POTENTIAL_SILENT_WARD"),
        monitor_wards_count=sum(1 for w in analyses if w.classification == "MONITOR"),
        insufficient_data_count=sum(1 for w in analyses if w.classification == "INSUFFICIENT_DATA"),
        data_source="synthetic_demo_seed" if e.meta else "live_database",
        is_synthetic_demo=bool(e.meta),
        wards=[_analysis_to_out(w) for w in analyses],
    )


@router.get("/{ward_id}/equity", response_model=EquityAdjustmentOut)
def get_single_ward_equity(ward_id: str):
    """Return Silent Ward Gap, classification, recommendation, and equity adjustment for one ward."""
    e = _get_engine()
    adapter = e.m1.f3_adapter
    records, wmeta = adapter.from_engine(e)
    analyses, adjustments = adapter.run_analysis(records, ward_metadata=wmeta)
    match = next((a for a in adjustments if a.ward_id == ward_id or a.ward_name.lower() == ward_id.lower()), None)
    if match is None:
        raise HTTPException(status_code=404, detail=f"Ward {ward_id} not found")
    return EquityAdjustmentOut(
        ward_id=match.ward_id,
        ward_name=match.ward_name,
        risk_percentile=match.risk_percentile,
        complaint_percentile=match.complaint_percentile,
        silent_ward_gap=match.silent_ward_gap,
        classification=match.classification,
        inspection_recommendation=match.inspection_recommendation,
        equity_adjustment_factor=match.equity_adjustment_factor,
        original_average_risk_score=match.original_average_risk_score,
        adjusted_risk_preview=match.adjusted_risk_preview,
        explanation=match.explanation,
    )


@router.post("/equity-adjustment", response_model=EquityAdjustmentResponse)
def compute_equity_adjustment(body: EquityAdjustmentRequest):
    """Integration-ready endpoint accepting Member 2 F3 outputs (or current snapshot if records empty)."""
    e = _get_engine()
    base_cfg = e.m1.settings.silent_ward
    cfg = SilentWardConfig(
        silent_gap_threshold_pct=(
            body.silent_gap_threshold_pct if body.silent_gap_threshold_pct is not None else base_cfg.silent_gap_threshold_pct
        ),
        monitor_gap_threshold_pct=base_cfg.monitor_gap_threshold_pct,
        min_assets_for_analysis=base_cfg.min_assets_for_analysis,
        high_risk_score_threshold=base_cfg.high_risk_score_threshold,
        high_risk_condition_threshold=base_cfg.high_risk_condition_threshold,
        equity_weight=body.equity_weight if body.equity_weight is not None else base_cfg.equity_weight,
        equity_max_factor=body.equity_max_factor if body.equity_max_factor is not None else base_cfg.equity_max_factor,
    )
    adapter = F3IntegrationAdapter(cfg)
    if body.records:
        records = adapter.from_payloads([r.model_dump() for r in body.records])
        wmeta = {}
        source = "external_f3_payload"
    else:
        records, wmeta = adapter.from_engine(e)
        source = "live_engine_f3_snapshot"

    _, adjustments = adapter.run_analysis(records, ward_metadata=wmeta)
    return EquityAdjustmentResponse(
        source=source,
        original_scores_preserved=True,
        adjustments=[
            EquityAdjustmentOut(
                ward_id=a.ward_id,
                ward_name=a.ward_name,
                risk_percentile=a.risk_percentile,
                complaint_percentile=a.complaint_percentile,
                silent_ward_gap=a.silent_ward_gap,
                classification=a.classification,
                inspection_recommendation=a.inspection_recommendation,
                equity_adjustment_factor=a.equity_adjustment_factor,
                original_average_risk_score=a.original_average_risk_score,
                adjusted_risk_preview=a.adjusted_risk_preview,
                explanation=a.explanation,
            )
            for a in adjustments
        ],
    )
