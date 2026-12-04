"""Module A-F: Consolidated Maintenance Case Generator with transactional integrity."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from app.config import Settings, get_settings
from app.database.repositories import Member1Repository
from app.models.maintenance_case import CaseEvidence, MaintenanceCase
from app.models.report import CitizenReport
from app.services.duplicate_detector import DuplicateDetectionResult
from app.services.evidence_trust import EvidenceTrustResult


@dataclass(frozen=True)
class CaseUpdateResult:
    case: MaintenanceCase
    evidence: CaseEvidence
    joined_existing: bool
    linked_report_ids: list[str]


def derive_verification_status(
    match_status: str,
    trust_score: float,
    missing_evidence: list[str] | None = None,
) -> str:
    if match_status in ("NO_MATCH", "NEEDS_VERIFICATION"):
        return "NEEDS_FIELD_CHECK"
    missing = missing_evidence or []
    if trust_score >= 0.65 and "pretrained_ai_verification" not in missing:
        return "VERIFIED"
    return "PENDING_VERIFICATION"


def recompute_case_aggregates(
    *,
    case: MaintenanceCase,
    linked_reports: list[CitizenReport],
    evidences: list[CaseEvidence],
    match_status: str,
    latest_trust: EvidenceTrustResult,
    updated_at: datetime,
) -> None:
    """Shared single source of truth for consolidating report/evidence metrics onto MaintenanceCase."""
    indep_scores = [e.evidence_trust_score for e in evidences if not e.is_duplicate]
    dup_count = sum(1 for e in evidences if e.is_duplicate)
    indep_count = len(evidences) - dup_count

    if indep_scores:
        best_score = max(indep_scores)
        bonus = min(0.25, 0.06 * max(0, len(indep_scores) - 1))
        agg_trust = round(min(1.0, best_score + bonus), 4)
    else:
        agg_trust = round(max((e.evidence_trust_score for e in evidences), default=0.0), 4)

    severities = [r.ai_severity for r in linked_reports if not r.is_duplicate] or [
        r.ai_severity for r in linked_reports
    ]
    agg_severity = round(sum(severities) / max(1, len(severities)), 4)

    case.number_of_reports = len(linked_reports)
    case.independent_report_count = indep_count
    case.duplicate_report_count = dup_count
    case.evidence_trust_score = agg_trust
    case.ai_severity = agg_severity
    if case.asset_matching_status != "CONFIRMED" and match_status == "CONFIRMED":
        case.asset_matching_status = "CONFIRMED"
    case.verification_status = derive_verification_status(
        case.asset_matching_status,
        latest_trust.trust_score,
        latest_trust.missing_evidence,
    )
    case.updated_at = updated_at


class CaseManagerService:
    """Creates and updates consolidated MaintenanceCase records per (asset_id, issue_category)."""

    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()

    def consolidate_report(
        self,
        *,
        repo: Member1Repository,
        report: CitizenReport,
        match_status: str,
        trust: EvidenceTrustResult,
        duplicate: DuplicateDetectionResult,
        ai_severity: float,
    ) -> CaseUpdateResult:
        window_start = report.submitted_at - timedelta(hours=self.settings.duplicates.case_window_hours)

        existing_case: MaintenanceCase | None = None
        if report.asset_id is not None:
            existing_case = repo.find_open_case(
                asset_id=report.asset_id,
                issue_category=report.issue_category,
                since=window_start,
            )

        now_ts = datetime.now(timezone.utc)
        joined = existing_case is not None
        if existing_case is None:
            cid = repo.next_case_id()
            case = MaintenanceCase(
                id=cid,
                asset_id=report.asset_id,
                ward_id=report.ward_id,
                issue_category=report.issue_category,
                number_of_reports=0,
                independent_report_count=0,
                duplicate_report_count=0,
                evidence_trust_score=0.0,
                ai_severity=round(ai_severity, 4),
                asset_matching_status=match_status,
                verification_status=derive_verification_status(
                    match_status, trust.trust_score, trust.missing_evidence
                ),
                maintenance_status="OPEN",
                created_at=report.submitted_at,
                updated_at=now_ts,
            )
            repo.session.add(case)
            repo.session.flush()
        else:
            case = existing_case

        report.case_id = case.id
        repo.session.flush()

        ev = CaseEvidence(
            case_id=case.id,
            report_id=report.id,
            asset_id=report.asset_id,
            gps_reliability=trust.G_gps_reliability,
            image_quality=trust.I_image_quality,
            ai_confidence=trust.A_ai_confidence,
            independent_corroboration=trust.C_independent_corroboration,
            evidence_trust_score=trust.trust_score,
            is_duplicate=duplicate.is_duplicate,
            duplicate_similarity=duplicate.similarity_score,
            duplicate_reason=duplicate.explanation if duplicate.is_duplicate else None,
            missing_evidence_json=trust.missing_evidence,
            breakdown_json=trust.breakdown,
            explanation=trust.explanation,
            created_at=now_ts,
        )
        repo.add_evidence(ev)

        linked_reports, _ = repo.list_reports(case_id=case.id, limit=1000)
        evidences = repo.list_case_evidence(case.id)

        recompute_case_aggregates(
            case=case,
            linked_reports=linked_reports,
            evidences=evidences,
            match_status=match_status,
            latest_trust=trust,
            updated_at=now_ts,
        )
        repo.session.flush()

        linked_ids = [r.id for r in sorted(linked_reports, key=lambda x: x.submitted_at)]
        return CaseUpdateResult(
            case=case,
            evidence=ev,
            joined_existing=joined,
            linked_report_ids=linked_ids,
        )
