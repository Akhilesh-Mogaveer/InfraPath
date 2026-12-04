"""Member 1 Reports & Duplicate Detection API routes."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query

from app.database.repositories import Member1Repository
from app.schemas.report import (
    DuplicateCandidateOut,
    DuplicateDetectRequest,
    DuplicateDetectResponse,
    ReportCreateJSON,
    ReportListOut,
    ReportSummaryOut,
)
from app.services.duplicate_detector import DuplicateDetectorService
from app.utils.validators import normalize_issue_category

router = APIRouter(prefix="/api/reports", tags=["Member 1 - Reports & Duplicates"])


def _get_engine():
    from app.main import E

    return E()


def _report_to_out(r) -> ReportSummaryOut:
    return ReportSummaryOut(
        id=r.id,
        case_id=r.case_id,
        asset_id=r.asset_id,
        ward_id=r.ward_id,
        reporter_ref=r.reporter_ref,
        infrastructure_type=r.infrastructure_type,
        issue_category=r.issue_category,
        latitude=r.latitude,
        longitude=r.longitude,
        gps_accuracy_m=r.gps_accuracy_m,
        photo_url=f"/api/photos/{r.photo_path}" if r.photo_path else None,
        phash=r.phash,
        description=r.description,
        ai_predicted_category=r.ai_predicted_category,
        ai_confidence=r.ai_confidence,
        ai_severity=r.ai_severity,
        ai_model_name=r.ai_model_name,
        ai_verification_status=r.ai_verification_status,
        matching_status=r.matching_status,
        match_distance_m=r.match_distance_m,
        match_confidence=r.match_confidence,
        is_duplicate=r.is_duplicate,
        duplicate_of_id=r.duplicate_of_id,
        duplicate_reason=r.duplicate_reason,
        evidence_trust_score=r.evidence_trust_score,
        submitted_at=r.submitted_at,
    )


@router.get("", response_model=ReportListOut)
def list_reports(
    asset_id: str | None = None,
    ward_id: str | None = None,
    case_id: str | None = None,
    category: str | None = None,
    duplicate_only: bool = False,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    e = _get_engine()
    with e.m1_db.session_scope() as session:
        repo = Member1Repository(session)
        items, total = repo.list_reports(
            asset_id=asset_id,
            ward_id=ward_id,
            case_id=case_id,
            issue_category=category,
            duplicate_only=duplicate_only,
            limit=limit,
            offset=offset,
        )
        return ReportListOut(
            total=total,
            limit=limit,
            offset=offset,
            items=[_report_to_out(r) for r in items],
        )


@router.get("/{report_id}", response_model=ReportSummaryOut)
def get_report(report_id: str):
    e = _get_engine()
    with e.m1_db.session_scope() as session:
        repo = Member1Repository(session)
        r = repo.get_report(report_id)
        if r is None:
            raise HTTPException(status_code=404, detail=f"Report {report_id} not found")
        return _report_to_out(r)


@router.post("/json")
def submit_report_json(body: ReportCreateJSON):
    """Ingest a structured JSON citizen report through the unified Engine + Member 1 pipeline."""
    e = _get_engine()
    try:
        res = e.submit_report(
            lon=body.longitude,
            lat=body.latitude,
            category=body.issue_category,
            accuracy_m=body.gps_accuracy_m,
            photo=None,
            note=body.description,
            reporter=body.reporter_ref,
            infrastructure_type=body.infrastructure_type,
            report_id=body.report_id,
            submitted_at=body.submitted_at,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    with e.m1_db.session_scope() as session:
        repo = Member1Repository(session)
        rep = repo.get_report(res["report_id"])
        case = repo.get_case(res["case_id"])
        linked, _ = repo.list_reports(case_id=res["case_id"], limit=500)
        report_out = _report_to_out(rep)
        case_out = {
            "case_id": case.id,
            "joined_existing": res["joined"],
            "number_of_reports": case.number_of_reports,
            "evidence_trust_score": case.evidence_trust_score,
            "ai_severity": case.ai_severity,
            "linked_report_ids": [r.id for r in linked],
        }

    return {
        "report": report_out,
        "match": {
            "matched_asset_id": res["asset_id"],
            "distance_m": res["snap"]["distance_m"],
            "match_confidence": res["match_confidence"],
            "matching_status": res["matching_status"],
            "explanation": res["snap"]["rule"],
        },
        "duplicate": res["duplicate_analysis"],
        "evidence_trust": res["evidence_trust"],
        "case": case_out,
    }


@router.post("/detect-duplicates", response_model=DuplicateDetectResponse)
def detect_duplicates(body: DuplicateDetectRequest):
    """Evaluate multi-signal duplicate likelihood against persisted reports."""
    e = _get_engine()
    detector = DuplicateDetectorService(e.m1.settings.duplicates)
    try:
        norm_cat = normalize_issue_category(body.issue_category)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    with e.m1_db.session_scope() as session:
        repo = Member1Repository(session)
        existing, _ = repo.list_reports(
            asset_id=body.asset_id,
            issue_category=norm_cat,
            limit=500,
        )
        if not existing and body.asset_id:
            existing, _ = repo.list_reports(asset_id=body.asset_id, limit=500)
        elif not existing:
            existing, _ = repo.list_reports(limit=500)

        existing_dicts = [
            {
                "id": r.id,
                "asset_id": r.asset_id,
                "issue_category": r.issue_category,
                "latitude": r.latitude,
                "longitude": r.longitude,
                "submitted_at": r.submitted_at,
                "reporter_ref": r.reporter_ref,
                "phash": r.phash,
                "image_embedding": r.image_embedding_json,
                "description": r.description,
                "is_duplicate": r.is_duplicate,
            }
            for r in existing
            if r.id != body.report_id
        ]

    try:
        res = detector.evaluate(
            asset_id=body.asset_id,
            issue_category=body.issue_category,
            latitude=body.latitude,
            longitude=body.longitude,
            submitted_at=body.submitted_at or datetime.now(timezone.utc),
            reporter_ref=body.reporter_ref,
            phash=body.phash,
            description=body.description,
            existing_reports=existing_dicts,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return DuplicateDetectResponse(
        is_duplicate=res.is_duplicate,
        duplicate_type=res.duplicate_type,
        matched_report_id=res.matched_report_id,
        similarity_score=res.similarity_score,
        signals=res.signals,
        candidates=[
            DuplicateCandidateOut(
                report_id=c.report_id,
                is_duplicate=c.is_duplicate,
                duplicate_type=c.duplicate_type,
                combined_similarity=c.combined_similarity,
                signals=c.signals,
                explanation=c.explanation,
            )
            for c in res.candidates
        ],
        explanation=res.explanation,
    )
