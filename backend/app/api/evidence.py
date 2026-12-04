"""Member 1 Evidence Trust & Asset Intelligence Dashboard API routes."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select

from app.database.repositories import Member1Repository
from app.models.asset import InfrastructureAsset
from app.models.maintenance_case import MaintenanceCase
from app.models.report import CitizenReport
from app.schemas.evidence import CaseEvidenceResponse, ReportEvidenceItemOut
from app.services.image_classifier import ROAD_ONNX_MODEL_INFO

router = APIRouter(tags=["Member 1 - Evidence Trust"])


def _get_engine():
    from app.main import E

    return E()


@router.get("/api/cases/{case_id}/evidence", response_model=CaseEvidenceResponse)
def get_case_evidence(case_id: str):
    """Return per-report Evidence Trust breakdown (T = 0.25G + 0.20I + 0.25A + 0.30C) for a case."""
    e = _get_engine()
    with e.m1_db.session_scope() as session:
        repo = Member1Repository(session)
        case = repo.get_case(case_id)
        if case is None:
            raise HTTPException(status_code=404, detail=f"Case {case_id} not found")
        evidences = repo.list_case_evidence(case_id)
        reports_map = {r.id: r for r in repo.list_reports(case_id=case_id, limit=500)[0]}

        items: list[ReportEvidenceItemOut] = []
        for ev in evidences:
            rep = reports_map.get(ev.report_id)
            items.append(
                ReportEvidenceItemOut(
                    report_id=ev.report_id,
                    reporter_ref=rep.reporter_ref if rep else "anon",
                    submitted_at=rep.submitted_at if rep else ev.created_at,
                    gps_reliability=ev.gps_reliability,
                    image_quality=ev.image_quality,
                    ai_confidence=ev.ai_confidence,
                    independent_corroboration=ev.independent_corroboration,
                    evidence_trust_score=ev.evidence_trust_score,
                    is_duplicate=ev.is_duplicate,
                    duplicate_similarity=ev.duplicate_similarity,
                    duplicate_reason=ev.duplicate_reason,
                    missing_evidence=ev.missing_evidence_json or [],
                    breakdown=ev.breakdown_json or {},
                    explanation=ev.explanation,
                )
            )

        return CaseEvidenceResponse(
            case_id=case.id,
            asset_id=case.asset_id,
            ward_id=case.ward_id,
            issue_category=case.issue_category,
            number_of_reports=case.number_of_reports,
            independent_report_count=case.independent_report_count,
            duplicate_report_count=case.duplicate_report_count,
            evidence_trust_score=case.evidence_trust_score,
            ai_severity=case.ai_severity,
            asset_matching_status=case.asset_matching_status,
            verification_status=case.verification_status,
            maintenance_status=case.maintenance_status,
            reports=items,
        )


@router.get("/api/evidence/summary")
def asset_intelligence_summary():
    """Aggregate KPIs for the Member 1 Asset Intelligence Dashboard."""
    e = _get_engine()
    with e.m1_db.session_scope() as session:
        total_reports = int(session.scalar(select(func.count()).select_from(CitizenReport)) or 0)
        dup_reports = int(
            session.scalar(select(func.count()).select_from(CitizenReport).where(CitizenReport.is_duplicate.is_(True)))
            or 0
        )
        matched_assets = int(
            session.scalar(
                select(func.count(func.distinct(CitizenReport.asset_id))).where(CitizenReport.asset_id.is_not(None))
            )
            or 0
        )
        total_cases = int(session.scalar(select(func.count()).select_from(MaintenanceCase)) or 0)
        provisional_assets = int(
            session.scalar(
                select(func.count()).select_from(InfrastructureAsset).where(InfrastructureAsset.is_provisional.is_(True))
            )
            or 0
        )
        avg_trust = float(session.scalar(select(func.avg(CitizenReport.evidence_trust_score))) or 0.0)
        avg_severity = float(session.scalar(select(func.avg(MaintenanceCase.ai_severity))) or 0.0)
        confirmed_cases = int(
            session.scalar(
                select(func.count())
                .select_from(MaintenanceCase)
                .where(MaintenanceCase.asset_matching_status == "CONFIRMED")
            )
            or 0
        )
        needs_verif_cases = int(
            session.scalar(
                select(func.count())
                .select_from(MaintenanceCase)
                .where(MaintenanceCase.asset_matching_status == "NEEDS_VERIFICATION")
            )
            or 0
        )
        confirmed_reports = int(
            session.scalar(
                select(func.count())
                .select_from(CitizenReport)
                .where(CitizenReport.matching_status == "CONFIRMED")
            )
            or 0
        )
        needs_verif_reports = int(
            session.scalar(
                select(func.count())
                .select_from(CitizenReport)
                .where(CitizenReport.matching_status == "NEEDS_VERIFICATION")
            )
            or 0
        )
        unmatched_reports = int(
            session.scalar(
                select(func.count())
                .select_from(CitizenReport)
                .where(CitizenReport.matching_status == "NO_MATCH")
            )
            or 0
        )
        manual_verif_reports = int(
            session.scalar(
                select(func.count())
                .select_from(CitizenReport)
                .where(CitizenReport.ai_verification_status != "AI_VERIFIED")
            )
            or 0
        )

    return {
        "total_citizen_reports": total_reports,
        "independent_reports": total_reports - dup_reports,
        "duplicate_reports": dup_reports,
        "matched_infrastructure_assets": matched_assets,
        "provisional_assets": provisional_assets,
        "confirmed_match_reports": confirmed_reports,
        "needs_verification_reports": needs_verif_reports,
        "unmatched_reports": unmatched_reports,
        "manual_verification_reports": manual_verif_reports,
        "consolidated_cases": total_cases,
        "confirmed_match_cases": confirmed_cases,
        "needs_verification_cases": needs_verif_cases,
        "average_evidence_trust": round(avg_trust, 4),
        "average_ai_severity": round(avg_severity, 4),
        "trust_formula": "T = 0.25G + 0.20I + 0.25A + 0.30C",
        "ai_model": e.m1.image_service.classifier.name,
        "ai_is_fallback": e.m1.image_service.classifier.is_fallback,
        "ai_model_info": (
            None
            if e.m1.image_service.classifier.is_fallback
            else {
                "model_id": ROAD_ONNX_MODEL_INFO["model_id"],
                "source_url": ROAD_ONNX_MODEL_INFO["source_url"],
                "weights_license": ROAD_ONNX_MODEL_INFO["weights_license"],
                "supported_categories": ROAD_ONNX_MODEL_INFO["supported_infrapath_categories"],
                "unsupported_categories": ROAD_ONNX_MODEL_INFO["unsupported_infrapath_categories"],
                "published_metrics": ROAD_ONNX_MODEL_INFO["published_metrics"],
            }
        ),
        "data_source": "synthetic_demo_seed" if e.meta else "live_database",
        "is_synthetic_demo": bool(e.meta),
    }
