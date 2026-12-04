"""Member 1 Consolidated Maintenance Case API routes."""
from __future__ import annotations

from fastapi import APIRouter, Query

from app.database.repositories import Member1Repository
from app.schemas.case import MaintenanceCaseListOut, MaintenanceCaseOut

router = APIRouter(prefix="/api/cases", tags=["Member 1 - Maintenance Cases"])


def _get_engine():
    from app.main import E

    return E()


@router.get("", response_model=MaintenanceCaseListOut)
def list_cases(
    ward_id: str | None = None,
    asset_id: str | None = None,
    issue_category: str | None = None,
    verification_status: str | None = None,
    maintenance_status: str | None = None,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    e = _get_engine()
    with e.m1_db.session_scope() as session:
        repo = Member1Repository(session)
        cases, total = repo.list_cases(
            ward_id=ward_id,
            asset_id=asset_id,
            issue_category=issue_category,
            verification_status=verification_status,
            maintenance_status=maintenance_status,
            limit=limit,
            offset=offset,
        )
        out: list[MaintenanceCaseOut] = []
        for c in cases:
            reps, _ = repo.list_reports(case_id=c.id, limit=500)
            out.append(
                MaintenanceCaseOut(
                    case_id=c.id,
                    asset_id=c.asset_id,
                    ward_id=c.ward_id,
                    issue_category=c.issue_category,
                    linked_report_ids=[r.id for r in reps],
                    number_of_reports=c.number_of_reports,
                    independent_report_count=c.independent_report_count,
                    duplicate_report_count=c.duplicate_report_count,
                    evidence_trust_score=c.evidence_trust_score,
                    ai_severity=c.ai_severity,
                    asset_matching_status=c.asset_matching_status,
                    created_timestamp=c.created_at,
                    updated_timestamp=c.updated_at,
                    verification_status=c.verification_status,
                    maintenance_status=c.maintenance_status,
                )
            )
        return MaintenanceCaseListOut(total=total, limit=limit, offset=offset, items=out)
