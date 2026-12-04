"""Reusable integration interface between Member 2's F3 Risk Engine and Member 1's Silent Ward Detector."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from app.config import SilentWardConfig, get_settings
from app.services.equity_adjustment import EquityAdjustmentResult, EquityAdjustmentService
from app.services.silent_ward_detector import F3AssetRecord, SilentWardDetectorService, WardAnalysisResult

OPEN_COMPLAINT_WINDOW_DAYS = 60


class F3IntegrationAdapter:
    """Bridges Member 2 F3 Risk Engine outputs into Module B without overwriting F3 scores."""

    def __init__(self, config: SilentWardConfig | None = None):
        self.config = config or get_settings().silent_ward
        self.detector = SilentWardDetectorService(self.config)
        self.adjuster = EquityAdjustmentService(self.config)

    def from_payloads(self, payloads: list[dict[str, Any]]) -> list[F3AssetRecord]:
        """Parse external Member 2 F3 JSON payloads (supporting common field aliases) safely."""
        records: list[F3AssetRecord] = []
        for item in payloads:
            ward_id = item.get("ward_id") if item.get("ward_id") is not None else item.get("zone")
            if ward_id is None:
                raise ValueError(f"Asset payload {item.get('asset_id', '?')} missing 'ward_id'/'zone'")
            cond = (
                item.get("infrastructure_condition")
                if item.get("infrastructure_condition") is not None
                else item.get("condition")
            )
            risk = item.get("risk_score") if item.get("risk_score") is not None else item.get("priority")
            complaints = (
                item.get("complaint_count")
                if item.get("complaint_count") is not None
                else item.get("reports", 0)
            )
            records.append(
                F3AssetRecord(
                    asset_id=str(item["asset_id"]),
                    ward_id=str(ward_id),
                    asset_type=str(item.get("asset_type") or item.get("type") or "unknown"),
                    infrastructure_condition=float(cond) if cond is not None else None,
                    risk_score=float(risk) if risk is not None else None,
                    complaint_count=int(complaints or 0),
                    asset_count=int(item["asset_count"]) if item.get("asset_count") is not None else None,
                    population=int(item["population"]) if item.get("population") is not None else None,
                    area_km2=float(item["area_km2"]) if item.get("area_km2") is not None else None,
                    exposure=float(item["exposure"]) if item.get("exposure") is not None else None,
                    ward_name=item.get("ward_name") or item.get("zone_name"),
                )
            )
        return records

    def from_engine(self, engine: Any) -> tuple[list[F3AssetRecord], dict[str, dict[str, Any]]]:
        """Thread-safely extract Member 2 F3 structural risk (PoF x CoF) and 60-day complaints."""
        with engine.lock:
            snap = engine.snapshot
            assets_copy = dict(engine.assets)
            zones_copy = dict(engine.zones)
            reports_copy = list(getattr(engine, "_reports", []))

        ts = datetime.now(timezone.utc)
        counts_by_asset: dict[str, int] = defaultdict(int)
        if reports_copy:
            for r in reports_copy:
                created = r["created_at"]
                if created.tzinfo is None:
                    created = created.replace(tzinfo=timezone.utc)
                if (ts - created).days <= OPEN_COMPLAINT_WINDOW_DAYS and r["asset_id"] in assets_copy:
                    counts_by_asset[r["asset_id"]] += 1
        else:
            for info in snap.case_info.values():
                if info.get("open"):
                    counts_by_asset[info["asset_id"]] += int(info.get("n", 0))

        ward_meta: dict[str, dict[str, Any]] = {}
        for zid, z in zones_copy.items():
            ward_meta[zid] = {
                "name": z.get("name", zid),
                "area_km2": z.get("area_km2"),
                "population": z.get("population"),
                "exposure_index": z.get("exposure_index"),
            }

        records: list[F3AssetRecord] = []
        for aid, a in assets_copy.items():
            sc = snap.scores.get(aid)
            if sc is None:
                continue
            # Structural F3 risk = PoF * CoF (independent of citizen complaints and rain forecast)
            structural_risk = round(float(sc.pof) * float(sc.cof), 4)
            wid = a.get("zone") or a.get("ward_id")
            if not wid:
                continue
            records.append(
                F3AssetRecord(
                    asset_id=aid,
                    ward_id=str(wid),
                    asset_type=str(a.get("type", "unknown")),
                    infrastructure_condition=float(a.get("condition", 50.0)),
                    risk_score=structural_risk,
                    complaint_count=counts_by_asset.get(aid, 0),
                    exposure=float(sc.cof_parts.get("exposure")) if sc.cof_parts.get("exposure") is not None else None,
                    ward_name=ward_meta.get(str(wid), {}).get("name"),
                )
            )
        return records, ward_meta

    def run_analysis(
        self,
        records: list[F3AssetRecord],
        ward_metadata: dict[str, dict[str, Any]] | None = None,
    ) -> tuple[list[WardAnalysisResult], list[EquityAdjustmentResult]]:
        analyses = self.detector.analyze_records(records, ward_metadata=ward_metadata)
        adjustments = self.adjuster.compute_adjustments(analyses)
        return analyses, adjustments
