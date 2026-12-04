"""Synchronizes InfraPath Engine state with Member 1 SQLAlchemy ORM tables and services."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import delete, insert, select

from app.config import Settings, get_settings
from app.database.connection import DatabaseManager
from app.database.repositories import Member1Repository
from app.models.asset import InfrastructureAsset
from app.models.maintenance_case import CaseEvidence, MaintenanceCase
from app.models.report import CitizenReport
from app.models.ward import Ward, WardEquityAnalysis
from app.services.asset_resolver import AssetResolverService
from app.services.case_manager import derive_verification_status, recompute_case_aggregates
from app.services.duplicate_detector import DuplicateDetectorService
from app.services.evidence_trust import calculate_evidence_trust
from app.services.image_classifier import ImageIntelligenceService
from app.integrations.f3_risk_engine import F3IntegrationAdapter
from app.utils.geospatial import asset_centroid_ll
from app.utils.validators import CORE_CATEGORY_MAP, normalize_issue_category


class Member1Bridge:
    """Connects Engine's live snapshot/seed data with Member 1 ORM tables and services."""

    def __init__(self, engine_obj: Any, db_manager: DatabaseManager, settings: Settings | None = None):
        self.engine = engine_obj
        self.db = db_manager
        self.settings = settings or get_settings()
        self.image_service = ImageIntelligenceService(
            self.settings.yolo_weights_path,
            onnx_path=self.settings.onnx_weights_path,
        )
        self.duplicate_service = DuplicateDetectorService(self.settings.duplicates)
        self.f3_adapter = F3IntegrationAdapter(self.settings.silent_ward)

    def build_resolver(self) -> AssetResolverService:
        with self.engine.lock:
            snapshot_assets = list(self.engine.assets.values())
        assets = [
            {
                "id": a["id"],
                "type": a["type"],
                "ward_id": a.get("zone"),
                "condition": a.get("condition", 50.0),
                "asset_status": "PROVISIONAL" if a.get("provisional") else "ACTIVE",
                "_geom": a.get("_geom"),
                "_geojson": a.get("_geojson"),
            }
            for a in snapshot_assets
        ]
        return AssetResolverService(assets, config=self.settings.matching)

    def sync_all(self) -> None:
        """Populate Member 1 ORM tables from Engine state cleanly in a single transaction."""
        snap = self.engine.snapshot
        if snap is None:
            return

        now_ts = datetime.now(timezone.utc)
        reps = self.engine.repo.reports()
        cases_db = {c["id"]: c for c in self.engine.repo.cases()}
        with self.db.session_scope() as session:
            # Wipe mutable Member 1 tables in FK-safe order; keep static wards & static assets if already seeded.
            for model in (CaseEvidence, CitizenReport, MaintenanceCase, WardEquityAnalysis):
                session.execute(delete(model))
            session.execute(delete(InfrastructureAsset).where(InfrastructureAsset.is_provisional.is_(True)))

            from sqlalchemy import func

            existing_wards = int(session.scalar(select(func.count()).select_from(Ward)) or 0)
            existing_static_assets = int(
                session.scalar(
                    select(func.count())
                    .select_from(InfrastructureAsset)
                    .where(InfrastructureAsset.is_provisional.is_(False))
                )
                or 0
            )

            # 1. Wards
            if existing_wards < len(self.engine.zones):
                session.execute(delete(Ward))
                ward_rows = [
                    {
                        "id": zid,
                        "name": z["name"],
                        "area_km2": z.get("area_km2"),
                        "population": z.get("population"),
                        "exposure_index": z.get("exposure_index"),
                        "created_at": now_ts,
                    }
                    for zid, z in self.engine.zones.items()
                ]
                if ward_rows:
                    session.execute(insert(Ward), ward_rows)

            # 2. InfrastructureAssets (static once, provisional every reset)
            if existing_static_assets != len(self.engine.static_assets):
                session.execute(delete(InfrastructureAsset))
                items_to_insert = self.engine.assets.values()
            else:
                items_to_insert = [a for a in self.engine.assets.values() if a.get("provisional")]

            asset_rows = []
            for a in items_to_insert:
                lon, lat = asset_centroid_ll(a)
                asset_rows.append(
                    {
                        "id": a["id"],
                        "asset_type": a["type"],
                        "latitude": round(lat, 6),
                        "longitude": round(lon, 6),
                        "ward_id": a.get("zone"),
                        "infrastructure_condition": float(a.get("condition", 50.0)),
                        "asset_status": "PROVISIONAL" if a.get("provisional") else "ACTIVE",
                        "is_provisional": bool(a.get("provisional", False)),
                        "geometry_json": a.get("_geojson"),
                        "props_json": {"zone": a.get("zone"), "street": a.get("street")},
                        "created_at": now_ts,
                    }
                )
            if asset_rows:
                session.execute(insert(InfrastructureAsset), asset_rows)

            # 3. MaintenanceCases & CitizenReports & CaseEvidence
            by_case: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for r in reps:
                by_case[r["case_id"]].append(r)

            case_rows = []
            report_rows = []
            evidence_rows = []

            seen_hashes_by_case: dict[str, dict[str, str]] = defaultdict(dict)
            seen_reporters_by_case: dict[str, dict[str, str]] = defaultdict(dict)

            for cid, c in cases_db.items():
                rs = sorted(by_case.get(cid, []), key=lambda x: x["created_at"])
                asset = self.engine.assets.get(c["asset_id"])
                ward_id = asset.get("zone") if asset else None
                is_prov = bool(asset.get("provisional")) if asset else False
                match_status = "NEEDS_VERIFICATION" if is_prov else ("CONFIRMED" if asset else "NO_MATCH")

                prior_in_case: list[dict[str, Any]] = []
                ev_trusts: list[float] = []
                indep_count = 0
                dup_count = 0
                sevs: list[float] = []

                for r in rs:
                    ph = r.get("phash")
                    rep_ref = str(r.get("reporter") or "anon")
                    dup_hash_of = seen_hashes_by_case[cid].get(ph) if ph else None
                    dup_rep_of = seen_reporters_by_case[cid].get(rep_ref) if rep_ref != "anon" else None
                    is_dup_photo = dup_hash_of is not None
                    is_same_rep = dup_rep_of is not None
                    is_dup = is_dup_photo or is_same_rep
                    dup_of_id = dup_hash_of or dup_rep_of

                    dist_m = r.get("snap_distance_m")
                    if dist_m is None and asset is not None:
                        dist_m = 5.0
                    sev_norm = round(max(0.0, min(1.0, float(r.get("severity", 3.0)) / 5.0)), 4)
                    sevs.append(sev_norm)

                    trust_res = calculate_evidence_trust(
                        latitude=float(r["lat"]),
                        longitude=float(r["lon"]),
                        gps_accuracy_m=r.get("gps_accuracy_m"),
                        distance_to_asset_m=dist_m,
                        match_radius_m=self.settings.matching.radius_for_type(asset["type"]) if asset else 50.0,
                        image_bytes=None,
                        has_photo_on_file=bool(r.get("photo")),
                        is_duplicate_photo=is_dup_photo,
                        classification_confidence=float(r.get("severity_conf", 0.5)),
                        predicted_category=r["category"],
                        reported_category=r["category"],
                        is_ai_fallback=(r.get("model") in ("seeded", "category-seeded") or "fallback" in str(r.get("model", ""))),
                        severity_score=sev_norm,
                        supporting_reports=prior_in_case,
                        current_reporter_ref=rep_ref,
                        current_phash=ph,
                        current_is_duplicate=is_dup,
                        config=self.settings.trust,
                    )

                    if is_dup:
                        dup_count += 1
                    else:
                        indep_count += 1
                        ev_trusts.append(trust_res.trust_score)
                        if ph:
                            seen_hashes_by_case[cid][ph] = r["id"]
                        if rep_ref != "anon":
                            seen_reporters_by_case[cid][rep_ref] = r["id"]

                    dup_reason = (
                        "Duplicate perceptual photo hash in case"
                        if is_dup_photo
                        else ("Repeat submission from same reporter in case" if is_same_rep else None)
                    )

                    prior_in_case.append(
                        {
                            "id": r["id"],
                            "reporter_ref": rep_ref,
                            "phash": ph,
                            "is_duplicate": is_dup,
                        }
                    )

                    report_rows.append(
                        {
                            "id": r["id"],
                            "case_id": cid,
                            "asset_id": r["asset_id"],
                            "ward_id": ward_id,
                            "reporter_ref": rep_ref,
                            "infrastructure_type": asset["type"] if asset else "road",
                            "issue_category": r["category"],
                            "latitude": float(r["lat"]),
                            "longitude": float(r["lon"]),
                            "gps_accuracy_m": r.get("gps_accuracy_m"),
                            "photo_path": r.get("photo_path"),
                            "phash": ph,
                            "image_embedding_json": None,
                            "description": r.get("note") or "",
                            "ai_predicted_category": r["category"],
                            "ai_confidence": float(r.get("severity_conf", 0.5)),
                            "ai_severity": sev_norm,
                            "ai_model_name": str(r.get("model") or "seeded"),
                            "ai_verification_status": (
                                "AI_VERIFIED"
                                if "YOLO" in str(r.get("model", ""))
                                else "MANUAL_VERIFICATION_REQUIRED"
                            ),
                            "matching_status": match_status,
                            "match_distance_m": dist_m,
                            "match_confidence": 0.9 if match_status == "CONFIRMED" else 0.5,
                            "is_duplicate": is_dup,
                            "duplicate_of_id": dup_of_id if is_dup else None,
                            "duplicate_reason": dup_reason,
                            "evidence_trust_score": trust_res.trust_score,
                            "submitted_at": r["created_at"],
                            "created_at": r["created_at"],
                        }
                    )

                    evidence_rows.append(
                        {
                            "case_id": cid,
                            "report_id": r["id"],
                            "asset_id": r["asset_id"],
                            "gps_reliability": trust_res.G_gps_reliability,
                            "image_quality": trust_res.I_image_quality,
                            "ai_confidence": trust_res.A_ai_confidence,
                            "independent_corroboration": trust_res.C_independent_corroboration,
                            "evidence_trust_score": trust_res.trust_score,
                            "is_duplicate": is_dup,
                            "duplicate_similarity": 1.0 if is_dup_photo else (0.75 if is_same_rep else 0.0),
                            "duplicate_reason": dup_reason,
                            "missing_evidence_json": trust_res.missing_evidence,
                            "breakdown_json": trust_res.breakdown,
                            "explanation": trust_res.explanation,
                            "created_at": r["created_at"],
                        }
                    )

                agg_trust = (
                    round(min(1.0, max(ev_trusts) + min(0.25, 0.06 * max(0, len(ev_trusts) - 1))), 4)
                    if ev_trusts
                    else 0.0
                )
                first_at = rs[0]["created_at"] if rs else c["created_at"]
                last_at = rs[-1]["created_at"] if rs else c["created_at"]
                m_status = "SCHEDULED" if c["status"] == "scheduled" else ("CLOSED" if c["status"] == "closed" else "OPEN")
                case_rows.append(
                    {
                        "id": cid,
                        "asset_id": c["asset_id"],
                        "ward_id": ward_id,
                        "issue_category": c["category"],
                        "number_of_reports": len(rs),
                        "independent_report_count": indep_count,
                        "duplicate_report_count": dup_count,
                        "evidence_trust_score": agg_trust,
                        "ai_severity": round(sum(sevs) / max(1, len(sevs)), 4),
                        "asset_matching_status": match_status,
                        "verification_status": "PENDING_VERIFICATION" if match_status == "CONFIRMED" else "NEEDS_FIELD_CHECK",
                        "maintenance_status": m_status,
                        "created_at": first_at,
                        "updated_at": last_at,
                    }
                )

            if case_rows:
                session.execute(insert(MaintenanceCase), case_rows)
            if report_rows:
                session.execute(insert(CitizenReport), report_rows)
            if evidence_rows:
                session.execute(insert(CaseEvidence), evidence_rows)

            # 4. WardEquityAnalysis snapshot
            records, wmeta = self.f3_adapter.from_engine(self.engine)
            analyses, adjustments = self.f3_adapter.run_analysis(records, ward_metadata=wmeta)
            adj_by_ward = {a.ward_id: a for a in adjustments}
            eq_rows = []
            for w in analyses:
                adj = adj_by_ward.get(w.ward_id)
                eq_rows.append(
                    {
                        "ward_id": w.ward_id,
                        "total_assets": w.total_assets,
                        "average_risk_score": w.average_risk_score,
                        "high_risk_asset_count": w.high_risk_asset_count,
                        "total_complaint_count": w.total_complaint_count,
                        "complaints_per_asset": w.complaints_per_asset,
                        "normalized_complaint_rate": w.normalized_complaint_rate,
                        "risk_percentile": w.risk_percentile,
                        "complaint_percentile": w.complaint_percentile,
                        "silent_ward_gap": w.silent_ward_gap,
                        "classification": w.classification,
                        "equity_adjustment_factor": adj.equity_adjustment_factor if adj else 1.0,
                        "inspection_recommendation": w.inspection_recommendation,
                        "explanation": w.explanation,
                        "analyzed_at": now_ts,
                    }
                )
            if eq_rows:
                session.execute(insert(WardEquityAnalysis), eq_rows)

    def record_submitted_report(
        self,
        *,
        report_id: str,
        case_id: str,
        asset_id: str,
        category: str,
        lon: float,
        lat: float,
        accuracy_m: float | None,
        photo_bytes: bytes | None,
        photo_path: str | None,
        phash: str | None,
        note: str,
        reporter: str,
        created_at: datetime,
        provisional: bool,
        snap_distance_m: float | None,
    ) -> dict[str, Any]:
        """Run Member 1 intelligence services and persist ORM records for a newly submitted report."""
        asset = self.engine.assets.get(asset_id)
        ward_id = asset.get("zone") if asset else None
        infra_type = asset["type"] if asset else "road"

        quality, ai_res = self.image_service.analyze(
            photo_bytes,
            category,
            allowed_formats=self.settings.allowed_image_formats,
        )

        from app.utils.image_processing import compute_color_edge_embedding

        embedding = compute_color_edge_embedding(photo_bytes) if photo_bytes else None

        resolver = self.build_resolver()
        match_res = resolver.resolve(
            latitude=lat,
            longitude=lon,
            infrastructure_type=infra_type,
            issue_category=category,
            gps_accuracy_m=accuracy_m,
            ward_known=ward_id is not None,
        )
        matching_status = "NEEDS_VERIFICATION" if provisional else match_res.matching_status

        with self.db.session_scope() as session:
            repo = Member1Repository(session)
            if asset is not None:
                alon, alat = asset_centroid_ll(asset)
                repo.upsert_asset(
                    InfrastructureAsset(
                        id=asset_id,
                        asset_type=infra_type,
                        latitude=round(alat, 6),
                        longitude=round(alon, 6),
                        ward_id=ward_id,
                        infrastructure_condition=float(asset.get("condition", 50.0)),
                        asset_status="PROVISIONAL" if provisional else "ACTIVE",
                        is_provisional=provisional,
                        geometry_json=asset.get("_geojson"),
                        props_json={k: v for k, v in asset.items() if not k.startswith("_")},
                    )
                )
                session.flush()

            prior_reports, _ = repo.list_reports(asset_id=asset_id, issue_category=category, limit=500)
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
                asset_id=asset_id,
                issue_category=category,
                latitude=lat,
                longitude=lon,
                submitted_at=created_at,
                reporter_ref=reporter,
                phash=phash,
                image_embedding=embedding,
                description=note,
                existing_reports=prior_dicts,
            )

            is_dup_photo = dup.duplicate_type == "exact_photo_duplicate"
            trust = calculate_evidence_trust(
                latitude=lat,
                longitude=lon,
                gps_accuracy_m=accuracy_m,
                distance_to_asset_m=snap_distance_m if snap_distance_m is not None else match_res.distance_m,
                match_radius_m=self.settings.matching.radius_for_type(infra_type),
                image_bytes=photo_bytes,
                quality_metrics=quality,
                is_duplicate_photo=is_dup_photo,
                classification_confidence=ai_res.confidence,
                predicted_category=ai_res.predicted_category,
                reported_category=category,
                is_ai_fallback=ai_res.is_fallback,
                severity_score=ai_res.severity_score,
                supporting_reports=prior_dicts,
                current_reporter_ref=reporter,
                current_phash=phash,
                current_is_duplicate=dup.is_duplicate,
                config=self.settings.trust,
            )

            # Ensure MaintenanceCase exists with exact case_id
            case = repo.get_case(case_id)
            if case is None:
                case = MaintenanceCase(
                    id=case_id,
                    asset_id=asset_id,
                    ward_id=ward_id,
                    issue_category=category,
                    number_of_reports=0,
                    independent_report_count=0,
                    duplicate_report_count=0,
                    evidence_trust_score=0.0,
                    ai_severity=ai_res.severity_score,
                    asset_matching_status=matching_status,
                    verification_status="PENDING_VERIFICATION" if matching_status == "CONFIRMED" else "NEEDS_FIELD_CHECK",
                    maintenance_status="OPEN",
                    created_at=created_at,
                    updated_at=created_at,
                )
                session.add(case)
                session.flush()

            rep_row = CitizenReport(
                id=report_id,
                case_id=case_id,
                asset_id=asset_id,
                ward_id=ward_id,
                reporter_ref=reporter,
                infrastructure_type=infra_type,
                issue_category=category,
                latitude=lat,
                longitude=lon,
                gps_accuracy_m=accuracy_m,
                photo_path=photo_path,
                phash=phash,
                image_embedding_json=embedding,
                description=note,
                ai_predicted_category=ai_res.predicted_category,
                ai_confidence=ai_res.confidence,
                ai_severity=ai_res.severity_score,
                ai_model_name=ai_res.model_name,
                ai_verification_status=ai_res.verification_status,
                matching_status=matching_status,
                match_distance_m=snap_distance_m if snap_distance_m is not None else match_res.distance_m,
                match_confidence=match_res.match_confidence,
                is_duplicate=dup.is_duplicate,
                duplicate_of_id=dup.matched_report_id,
                duplicate_reason=dup.explanation if dup.is_duplicate else None,
                evidence_trust_score=trust.trust_score,
                submitted_at=created_at,
                created_at=created_at,
            )
            repo.add_report(rep_row)

            ev_row = CaseEvidence(
                case_id=case_id,
                report_id=report_id,
                asset_id=asset_id,
                gps_reliability=trust.G_gps_reliability,
                image_quality=trust.I_image_quality,
                ai_confidence=trust.A_ai_confidence,
                independent_corroboration=trust.C_independent_corroboration,
                evidence_trust_score=trust.trust_score,
                is_duplicate=dup.is_duplicate,
                duplicate_similarity=dup.similarity_score,
                duplicate_reason=dup.explanation if dup.is_duplicate else None,
                missing_evidence_json=trust.missing_evidence,
                breakdown_json=trust.breakdown,
                explanation=trust.explanation,
                created_at=created_at,
            )
            repo.add_evidence(ev_row)

            # Update case aggregates using shared CaseManager logic
            all_reps, _ = repo.list_reports(case_id=case_id, limit=1000)
            all_evs = repo.list_case_evidence(case_id)
            recompute_case_aggregates(
                case=case,
                linked_reports=all_reps,
                evidences=all_evs,
                match_status=matching_status,
                latest_trust=trust,
                updated_at=created_at,
            )
            session.flush()

        return {
            "matching_status": matching_status,
            "match_confidence": match_res.match_confidence,
            "evidence_trust": {
                "formula": "T = 0.25G + 0.20I + 0.25A + 0.30C",
                "trust_score": trust.trust_score,
                "G_gps_reliability": trust.G_gps_reliability,
                "I_image_quality": trust.I_image_quality,
                "A_ai_confidence": trust.A_ai_confidence,
                "C_independent_corroboration": trust.C_independent_corroboration,
                "missing_evidence": trust.missing_evidence,
                "explanation": trust.explanation,
            },
            "ai_assessment": {
                "predicted_category": ai_res.predicted_category,
                "confidence": ai_res.confidence,
                "severity_score": ai_res.severity_score,
                "model_name": ai_res.model_name,
                "verification_status": ai_res.verification_status,
                "is_fallback": ai_res.is_fallback,
            },
            "duplicate_analysis": {
                "is_duplicate": dup.is_duplicate,
                "duplicate_type": dup.duplicate_type,
                "matched_report_id": dup.matched_report_id,
                "similarity_score": dup.similarity_score,
                "explanation": dup.explanation,
            },
        }
