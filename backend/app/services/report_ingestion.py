"""Module A-A: Citizen Report Ingestion with validation, safe image storage, and full pipeline orchestration."""
from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import Settings, get_settings
from app.database.connection import DatabaseManager, get_db_manager
from app.database.repositories import Member1Repository
from app.models.asset import InfrastructureAsset
from app.models.report import CitizenReport
from app.services.asset_resolver import AssetMatchResult, AssetResolverService
from app.services.case_manager import CaseManagerService, CaseUpdateResult
from app.services.duplicate_detector import DuplicateDetectionResult, DuplicateDetectorService
from app.services.evidence_trust import EvidenceTrustResult, calculate_evidence_trust
from app.services.image_classifier import ImageClassificationResult, ImageIntelligenceService
from app.utils.image_processing import (
    ImageQualityMetrics,
    compute_color_edge_embedding,
    compute_dhash,
    sanitize_extension,
)
from app.utils.validators import (
    CATEGORY_TO_INFRA_TYPE,
    normalize_infrastructure_type,
    normalize_issue_category,
    parse_timestamp,
    sanitize_identifier,
    sanitize_text,
    validate_coordinates,
    validate_gps_accuracy,
)

logger = logging.getLogger(__name__)


@dataclass
class IngestedReportResult:
    report: CitizenReport
    match: AssetMatchResult
    duplicate: DuplicateDetectionResult
    ai: ImageClassificationResult
    image_quality: ImageQualityMetrics
    trust: EvidenceTrustResult
    case_update: CaseUpdateResult
    provisional_created: bool


class ReportIngestionService:
    """Validates, stores, resolves, deduplicates, scores, and consolidates citizen reports."""

    def __init__(
        self,
        *,
        db_manager: DatabaseManager | None = None,
        settings: Settings | None = None,
        image_service: ImageIntelligenceService | None = None,
        duplicate_service: DuplicateDetectorService | None = None,
        case_manager: CaseManagerService | None = None,
    ):
        self.settings = settings or get_settings()
        self.db = db_manager or get_db_manager(self.settings.database_url)
        self.image_service = image_service or ImageIntelligenceService(
            self.settings.yolo_weights_path,
            onnx_path=self.settings.onnx_weights_path,
        )
        self.duplicate_service = duplicate_service or DuplicateDetectorService(self.settings.duplicates)
        self.case_manager = case_manager or CaseManagerService(self.settings)

    def _safe_save_photo(
        self,
        report_id: str,
        photo_bytes: bytes,
        filename: str | None,
        format_name: str | None,
    ) -> str:
        upload_dir = Path(self.settings.upload_dir).resolve()
        upload_dir.mkdir(parents=True, exist_ok=True)
        ext = sanitize_extension(filename, format_name)
        safe_name = f"{sanitize_identifier(report_id, default='RP')}{ext}"
        target = (upload_dir / safe_name).resolve()
        if upload_dir not in target.parents:
            raise ValueError("Invalid upload target path")
        target.write_bytes(photo_bytes)
        return safe_name

    def ingest(
        self,
        *,
        latitude: float,
        longitude: float,
        issue_category: str,
        infrastructure_type: str | None = None,
        gps_accuracy_m: float | None = None,
        description: str | None = "",
        reporter_ref: str | None = "anon",
        report_id: str | None = None,
        submitted_at: datetime | str | None = None,
        photo_bytes: bytes | None = None,
        photo_filename: str | None = None,
        resolver: AssetResolverService | None = None,
        ward_lookup_fn: Any = None,
    ) -> IngestedReportResult:
        # 1. Input validation & sanitization
        lat, lon = validate_coordinates(latitude, longitude)
        acc = validate_gps_accuracy(gps_accuracy_m)
        cat = normalize_issue_category(issue_category)
        infra_type = (
            normalize_infrastructure_type(infrastructure_type)
            if infrastructure_type
            else CATEGORY_TO_INFRA_TYPE.get(cat, "road")
        )
        if cat != "other_damage" and infra_type != CATEGORY_TO_INFRA_TYPE.get(cat):
            raise ValueError(
                f"Infrastructure type {infra_type!r} is incompatible with issue category {cat!r}"
            )
        clean_desc = sanitize_text(description, max_len=1000)
        clean_reporter = sanitize_identifier(reporter_ref, default="anon", max_len=64)
        sub_ts = parse_timestamp(submitted_at)

        # 2. Image validation, file-size restriction & OpenCV preprocessing
        if photo_bytes is not None:
            if len(photo_bytes) == 0:
                raise ValueError("Uploaded photograph file is empty")
            if len(photo_bytes) > self.settings.max_upload_bytes:
                raise ValueError(
                    f"Photograph exceeds maximum allowed size of {self.settings.max_upload_bytes} bytes"
                )
        quality, ai_res = self.image_service.analyze(
            photo_bytes,
            cat,
            allowed_formats=self.settings.allowed_image_formats,
        )
        if photo_bytes is not None and not quality.valid:
            raise ValueError(quality.error or "Invalid or unsupported photograph format")

        phash = compute_dhash(photo_bytes) if photo_bytes else None
        embedding = compute_color_edge_embedding(photo_bytes) if photo_bytes else None

        # 3. Transactional ingestion -> matching -> duplicate check -> trust -> case consolidation
        with self.db.session_scope() as session:
            repo = Member1Repository(session)
            rid = sanitize_identifier(report_id, default="") if report_id else ""
            if not rid:
                rid = repo.next_report_id()
            elif repo.get_report(rid) is not None:
                raise ValueError(f"Report ID {rid!r} already exists")

            if resolver is None:
                db_assets = [
                    {
                        "id": a.id,
                        "asset_type": a.asset_type,
                        "latitude": a.latitude,
                        "longitude": a.longitude,
                        "ward_id": a.ward_id,
                        "infrastructure_condition": a.infrastructure_condition,
                        "asset_status": a.asset_status,
                        "_geojson": a.geometry_json,
                    }
                    for a in repo.list_assets()
                ]
                resolver = AssetResolverService(db_assets, config=self.settings.matching)

            ward_id = ward_lookup_fn(lat, lon) if ward_lookup_fn else None
            match = resolver.resolve(
                latitude=lat,
                longitude=lon,
                infrastructure_type=infra_type,
                issue_category=cat,
                gps_accuracy_m=acc,
                ward_known=ward_id is not None or ward_lookup_fn is None,
            )

            provisional_created = False
            matched_asset_id = match.matched_asset_id
            if matched_asset_id is None and match.should_create_provisional and ward_id is not None:
                # Create provisional asset only when sufficient location & ward context exists
                existing_assets = repo.list_assets()
                prov_num = sum(1 for a in existing_assets if a.is_provisional) + 1
                pid = f"P-{prov_num:03d}"
                while repo.get_asset(pid) is not None:
                    prov_num += 1
                    pid = f"P-{prov_num:03d}"
                prov_asset = InfrastructureAsset(
                    id=pid,
                    asset_type=infra_type,
                    latitude=lat,
                    longitude=lon,
                    ward_id=ward_id,
                    infrastructure_condition=max(5.0, round(100.0 - ai_res.severity_score * 80.0, 1)),
                    asset_status="PROVISIONAL",
                    is_provisional=True,
                    geometry_json={"type": "Point", "coordinates": [lon, lat]},
                    props_json={"created_from_report": rid},
                )
                repo.upsert_asset(prov_asset)
                matched_asset_id = pid
                provisional_created = True
            elif matched_asset_id is not None:
                matched_asset = repo.get_asset(matched_asset_id)
                if matched_asset and matched_asset.ward_id:
                    ward_id = matched_asset.ward_id

            # Existing reports for duplicate detection (filtered by same asset or nearby)
            prior_reports, _ = repo.list_reports(
                asset_id=matched_asset_id if matched_asset_id else None,
                issue_category=cat,
                limit=500,
            )
            prior_dicts = [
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
                for r in prior_reports
            ]
            dup = self.duplicate_service.evaluate(
                asset_id=matched_asset_id,
                issue_category=cat,
                latitude=lat,
                longitude=lon,
                submitted_at=sub_ts,
                reporter_ref=clean_reporter,
                phash=phash,
                image_embedding=embedding,
                description=clean_desc,
                existing_reports=prior_dicts,
            )

            # Evidence Trust Engine T = 0.25G + 0.20I + 0.25A + 0.30C
            is_dup_photo = dup.duplicate_type == "exact_photo_duplicate"
            trust = calculate_evidence_trust(
                latitude=lat,
                longitude=lon,
                gps_accuracy_m=acc,
                distance_to_asset_m=match.distance_m,
                match_radius_m=match.radius_used_m,
                image_bytes=photo_bytes,
                quality_metrics=quality,
                is_duplicate_photo=is_dup_photo,
                classification_confidence=ai_res.confidence,
                predicted_category=ai_res.predicted_category,
                reported_category=cat,
                is_ai_fallback=ai_res.is_fallback,
                severity_score=ai_res.severity_score,
                supporting_reports=prior_dicts,
                current_reporter_ref=clean_reporter,
                current_phash=phash,
                current_is_duplicate=dup.is_duplicate,
                config=self.settings.trust,
            )

            photo_path: str | None = None
            if photo_bytes is not None:
                photo_path = self._safe_save_photo(rid, photo_bytes, photo_filename, quality.format_name)

            # Persist original report — never discarded
            report_row = CitizenReport(
                id=rid,
                case_id=None,
                asset_id=matched_asset_id,
                ward_id=ward_id,
                reporter_ref=clean_reporter,
                infrastructure_type=infra_type,
                issue_category=cat,
                latitude=lat,
                longitude=lon,
                gps_accuracy_m=acc,
                photo_path=photo_path,
                phash=phash,
                image_embedding_json=embedding,
                description=clean_desc,
                ai_predicted_category=ai_res.predicted_category,
                ai_confidence=ai_res.confidence,
                ai_severity=ai_res.severity_score,
                ai_model_name=ai_res.model_name,
                ai_verification_status=ai_res.verification_status,
                matching_status="NEEDS_VERIFICATION" if provisional_created else match.matching_status,
                match_distance_m=match.distance_m,
                match_confidence=match.match_confidence,
                is_duplicate=dup.is_duplicate,
                duplicate_of_id=dup.matched_report_id,
                duplicate_reason=dup.explanation if dup.is_duplicate else None,
                evidence_trust_score=trust.trust_score,
                submitted_at=sub_ts,
                created_at=datetime.now(timezone.utc),
            )
            repo.add_report(report_row)

            # Consolidate into MaintenanceCase + CaseEvidence inside same transaction
            case_update = self.case_manager.consolidate_report(
                repo=repo,
                report=report_row,
                match_status=report_row.matching_status,
                trust=trust,
                duplicate=dup,
                ai_severity=ai_res.severity_score,
            )

            logger.info(
                "Ingested report %s (asset=%s status=%s case=%s trust=%.3f dup=%s)",
                rid,
                matched_asset_id,
                report_row.matching_status,
                case_update.case.id,
                trust.trust_score,
                dup.is_duplicate,
            )

        return IngestedReportResult(
            report=report_row,
            match=match,
            duplicate=dup,
            ai=ai_res,
            image_quality=quality,
            trust=trust,
            case_update=case_update,
            provisional_created=provisional_created,
        )
