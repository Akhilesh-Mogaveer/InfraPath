"""Tests for Module B Silent Ward Detector & Equity Adjustment."""
from __future__ import annotations

import json
from pathlib import Path

from app.config import SilentWardConfig
from app.integrations.f3_risk_engine import F3IntegrationAdapter
from app.services.silent_ward_detector import F3AssetRecord, SilentWardDetectorService


def test_ward_risk_complaint_normalization_and_silent_ward_scenario():
    data_dir = Path(__file__).resolve().parents[1] / "data"
    wards_json = json.loads((data_dir / "sample_wards" / "synthetic_wards.json").read_text(encoding="utf-8"))
    assets_json = json.loads((data_dir / "sample_assets" / "synthetic_assets.json").read_text(encoding="utf-8"))

    wmeta = {
        w["ward_id"]: {"name": w["ward_name"], "population": w["population"], "area_km2": w["area_km2"]}
        for w in wards_json["wards"]
    }
    records = [
        F3AssetRecord(
            asset_id=a["asset_id"],
            ward_id=a["ward_id"],
            asset_type=a["asset_type"],
            infrastructure_condition=a["infrastructure_condition"],
            risk_score=a["risk_score"],
            complaint_count=a["complaint_count"],
        )
        for a in assets_json["assets"]
    ]

    detector = SilentWardDetectorService(SilentWardConfig(min_assets_for_analysis=5))
    results = detector.analyze_records(records, ward_metadata=wmeta)
    by_ward = {r.ward_id: r for r in results}

    # Ward B has high risk & low complaints -> POTENTIAL_SILENT_WARD
    assert by_ward["WARD-B"].classification == "POTENTIAL_SILENT_WARD"
    assert by_ward["WARD-B"].risk_percentile == 100.0
    assert by_ward["WARD-B"].complaint_percentile == 0.0
    assert by_ward["WARD-B"].silent_ward_gap == 100.0

    # Ward A has high complaints & lower risk -> NORMAL (negative gap)
    assert by_ward["WARD-A"].classification == "NORMAL"
    assert by_ward["WARD-A"].silent_ward_gap < 0.0


def test_insufficient_data_handling():
    records = [
        F3AssetRecord("A-1", "WARD-SMALL", "road", 20.0, 75.0, complaint_count=0),
        F3AssetRecord("A-2", "WARD-SMALL", "drain", 15.0, 85.0, complaint_count=0),
    ]
    detector = SilentWardDetectorService(SilentWardConfig(min_assets_for_analysis=5))
    res = detector.analyze_records(records)
    assert len(res) == 1
    assert res[0].classification == "INSUFFICIENT_DATA"
    assert res[0].has_sufficient_data is False


def test_equity_adjustment_preserves_original_f3_scores():
    adapter = F3IntegrationAdapter(SilentWardConfig(min_assets_for_analysis=5, equity_weight=0.5, equity_max_factor=1.25))
    payloads = []
    for i in range(5):
        payloads.append({"asset_id": f"S-{i}", "ward_id": "SILENT", "risk_score": 80.0, "complaint_count": 0})
        payloads.append({"asset_id": f"L-{i}", "ward_id": "LOUD", "risk_score": 20.0, "complaint_count": 10})
    records = adapter.from_payloads(payloads)
    _, adjustments = adapter.run_analysis(records)
    by_w = {a.ward_id: a for a in adjustments}

    assert by_w["SILENT"].classification == "POTENTIAL_SILENT_WARD"
    assert by_w["SILENT"].equity_adjustment_factor == 1.25
    assert by_w["SILENT"].original_average_risk_score == 80.0
    assert by_w["SILENT"].adjusted_risk_preview == 100.0

    assert by_w["LOUD"].classification == "NORMAL"
    assert by_w["LOUD"].equity_adjustment_factor == 1.0
    assert by_w["LOUD"].original_average_risk_score == 20.0
