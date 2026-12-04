"""Module B: Silent Ward Detector for Ward Equity Intelligence."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from app.config import SilentWardConfig, get_settings


@dataclass(frozen=True)
class F3AssetRecord:
    """Expected input record from Member 2's F3 Risk Engine."""

    asset_id: str
    ward_id: str
    asset_type: str
    infrastructure_condition: float | None
    risk_score: float | None
    complaint_count: int = 0
    asset_count: int | None = None
    population: int | None = None
    area_km2: float | None = None
    exposure: float | None = None
    ward_name: str | None = None


@dataclass(frozen=True)
class WardAnalysisResult:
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
    classification: str  # POTENTIAL_SILENT_WARD | MONITOR | NORMAL | INSUFFICIENT_DATA
    inspection_recommendation: str
    explanation: str
    population: int | None = None
    area_km2: float | None = None
    avg_exposure: float | None = None
    has_sufficient_data: bool = True


def _percentile_ranks_100(values: dict[str, float]) -> dict[str, float]:
    """Compute rank-based percentiles on [0, 100] with mid-rank ties."""
    if not values:
        return {}
    keys = sorted(values, key=lambda k: values[k])
    n = len(keys)
    if n == 1:
        return {keys[0]: 50.0}
    out: dict[str, float] = {}
    i = 0
    while i < n:
        j = i
        while j + 1 < n and values[keys[j + 1]] == values[keys[i]]:
            j += 1
        pct = ((i + j) / 2.0) / (n - 1) * 100.0
        for k in keys[i : j + 1]:
            out[k] = round(pct, 2)
        i = j + 1
    return out


class SilentWardDetectorService:
    """Identifies wards with high structural risk and unusually low citizen complaint activity."""

    def __init__(self, config: SilentWardConfig | None = None):
        self.config = config or get_settings().silent_ward

    def analyze_records(
        self,
        records: list[F3AssetRecord],
        ward_metadata: dict[str, dict[str, Any]] | None = None,
    ) -> list[WardAnalysisResult]:
        if not records:
            return []

        meta = ward_metadata or {}
        by_ward: dict[str, list[F3AssetRecord]] = defaultdict(list)
        for rec in records:
            if rec.ward_id:
                by_ward[rec.ward_id].append(rec)

        ward_stats: dict[str, dict[str, Any]] = {}
        eligible_risk: dict[str, float] = {}
        eligible_complaint_rate: dict[str, float] = {}

        for wid, items in by_ward.items():
            wmeta = meta.get(wid, {})
            wname = wmeta.get("name") or next((r.ward_name for r in items if r.ward_name), wid)
            declared_asset_count = next((r.asset_count for r in items if r.asset_count is not None), None)
            total_assets = max(len(items), int(declared_asset_count)) if declared_asset_count else len(items)

            valid_risks = [float(r.risk_score) for r in items if r.risk_score is not None]
            total_complaints = sum(max(0, int(r.complaint_count)) for r in items)

            pop = wmeta.get("population") or next((r.population for r in items if r.population), None)
            area = wmeta.get("area_km2") or next((r.area_km2 for r in items if r.area_km2), None)
            exposures = [float(r.exposure) for r in items if r.exposure is not None]
            avg_exp = sum(exposures) / len(exposures) if exposures else wmeta.get("exposure_index")

            if not valid_risks or total_assets < self.config.min_assets_for_analysis:
                ward_stats[wid] = {
                    "ward_name": wname,
                    "total_assets": total_assets,
                    "avg_risk": round(sum(valid_risks) / len(valid_risks), 3) if valid_risks else 0.0,
                    "high_risk_count": sum(
                        1
                        for r in items
                        if (r.risk_score is not None and r.risk_score >= self.config.high_risk_score_threshold)
                        or (r.infrastructure_condition is not None and r.infrastructure_condition < self.config.high_risk_condition_threshold)
                    ),
                    "total_complaints": total_complaints,
                    "complaints_per_asset": round(total_complaints / max(1, total_assets), 4),
                    "normalized_rate": round(total_complaints / max(1, total_assets), 4),
                    "population": pop,
                    "area_km2": area,
                    "avg_exposure": round(avg_exp, 4) if avg_exp is not None else None,
                    "sufficient": False,
                }
                continue

            avg_risk = sum(valid_risks) / len(valid_risks)
            high_risk_count = sum(
                1
                for r in items
                if (r.risk_score is not None and r.risk_score >= self.config.high_risk_score_threshold)
                or (r.infrastructure_condition is not None and r.infrastructure_condition < self.config.high_risk_condition_threshold)
            )
            cpa = total_complaints / max(1, total_assets)

            # Normalize complaint activity by asset count and available population/exposure
            norm_rate = cpa
            if pop and pop > 0:
                per_10k_pop = total_complaints / (pop / 10_000.0)
                norm_rate = 0.70 * cpa + 0.30 * (per_10k_pop / 10.0)
            if avg_exp is not None and avg_exp > 0:
                norm_rate = norm_rate / max(0.5, min(1.5, float(avg_exp)))

            ward_stats[wid] = {
                "ward_name": wname,
                "total_assets": total_assets,
                "avg_risk": round(avg_risk, 3),
                "high_risk_count": high_risk_count,
                "total_complaints": total_complaints,
                "complaints_per_asset": round(cpa, 4),
                "normalized_rate": round(norm_rate, 4),
                "population": pop,
                "area_km2": area,
                "avg_exposure": round(avg_exp, 4) if avg_exp is not None else None,
                "sufficient": True,
            }
            eligible_risk[wid] = avg_risk
            eligible_complaint_rate[wid] = norm_rate

        risk_pcts = _percentile_ranks_100(eligible_risk)
        comp_pcts = _percentile_ranks_100(eligible_complaint_rate)

        results: list[WardAnalysisResult] = []
        for wid, st in ward_stats.items():
            if not st["sufficient"]:
                results.append(
                    WardAnalysisResult(
                        ward_id=wid,
                        ward_name=st["ward_name"],
                        total_assets=st["total_assets"],
                        average_risk_score=st["avg_risk"],
                        high_risk_asset_count=st["high_risk_count"],
                        total_complaint_count=st["total_complaints"],
                        complaints_per_asset=st["complaints_per_asset"],
                        complaints_per_100_assets=round(st["complaints_per_asset"] * 100.0, 2),
                        normalized_complaint_rate=st["normalized_rate"],
                        risk_percentile=0.0,
                        complaint_percentile=0.0,
                        silent_ward_gap=0.0,
                        classification="INSUFFICIENT_DATA",
                        inspection_recommendation=(
                            f"Gather baseline asset inventory/risk records for {st['ward_name']} "
                            f"(currently {st['total_assets']} assets < minimum {self.config.min_assets_for_analysis})."
                        ),
                        explanation=(
                            f"Insufficient data for statistical percentile comparison in {st['ward_name']} "
                            f"({st['total_assets']} assets)."
                        ),
                        population=st["population"],
                        area_km2=st["area_km2"],
                        avg_exposure=st["avg_exposure"],
                        has_sufficient_data=False,
                    )
                )
                continue

            rp = risk_pcts[wid]
            cp = comp_pcts[wid]
            gap = round(rp - cp, 2)

            if gap >= self.config.silent_gap_threshold_pct:
                cls = "POTENTIAL_SILENT_WARD"
                rec = (
                    f"Schedule proactive field verification in {st['ward_name']} "
                    f"(focus on {st['high_risk_count']} high-risk assets) and review citizen outreach channels. "
                    "Signal indicates potential under-reporting requiring verification."
                )
                exp = (
                    f"{st['ward_name']} shows a potential under-reporting signal: "
                    f"risk percentile {rp:.1f} exceeds complaint percentile {cp:.1f} "
                    f"(SilentWardGap = +{gap:.1f} >= {self.config.silent_gap_threshold_pct:.0f})."
                )
            elif gap >= self.config.monitor_gap_threshold_pct:
                cls = "MONITOR"
                rec = (
                    f"Monitor reporting trends in {st['ward_name']} and spot-check top-risk assets "
                    "during routine ward inspections."
                )
                exp = (
                    f"{st['ward_name']} has a moderate positive gap (RiskPercentile {rp:.1f} - "
                    f"ComplaintPercentile {cp:.1f} = +{gap:.1f}); flagged for monitoring."
                )
            else:
                cls = "NORMAL"
                rec = "Standard reactive + scheduled maintenance workflow; no under-reporting signal detected."
                exp = (
                    f"Complaint activity in {st['ward_name']} keeps pace with or exceeds structural risk "
                    f"(RiskPercentile {rp:.1f}, ComplaintPercentile {cp:.1f}, gap {gap:+.1f})."
                )

            results.append(
                WardAnalysisResult(
                    ward_id=wid,
                    ward_name=st["ward_name"],
                    total_assets=st["total_assets"],
                    average_risk_score=st["avg_risk"],
                    high_risk_asset_count=st["high_risk_count"],
                    total_complaint_count=st["total_complaints"],
                    complaints_per_asset=st["complaints_per_asset"],
                    complaints_per_100_assets=round(st["complaints_per_asset"] * 100.0, 2),
                    normalized_complaint_rate=st["normalized_rate"],
                    risk_percentile=rp,
                    complaint_percentile=cp,
                    silent_ward_gap=gap,
                    classification=cls,
                    inspection_recommendation=rec,
                    explanation=exp,
                    population=st["population"],
                    area_km2=st["area_km2"],
                    avg_exposure=st["avg_exposure"],
                    has_sufficient_data=True,
                )
            )

        results.sort(key=lambda r: (-r.silent_ward_gap, -r.risk_percentile, r.ward_id))
        return results
