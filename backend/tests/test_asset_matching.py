"""Tests for Module A-B Geospatial Report-to-Asset Resolver."""
from __future__ import annotations

from shapely.geometry import LineString, Point, box

from app.config import MatchingConfig
from app.engine.geo import to_ll
from app.services.asset_resolver import AssetResolverService


def _ll_asset(aid: str, atype: str, x: float, y: float, geom=None, ward: str = "W-1") -> dict:
    lon, lat = to_ll(x, y)
    return {
        "id": aid,
        "type": atype,
        "latitude": lat,
        "longitude": lon,
        "ward_id": ward,
        "infrastructure_condition": 40.0,
        "asset_status": "ACTIVE",
        "_geom": geom if geom is not None else Point(x, y),
    }


def _resolver() -> AssetResolverService:
    assets = [
        _ll_asset("R-1", "road", 50, 0, geom=LineString([(0, 0), (100, 0)])),
        _ll_asset("R-2", "road", 50, 4, geom=LineString([(0, 4), (100, 4)])),  # close parallel road for ambiguity test
        _ll_asset("D-1", "drain", 50, 200, geom=LineString([(0, 200), (100, 200)])),
        _ll_asset("L-1", "streetlight", 50, 205),  # streetlight right next to D-1
        _ll_asset("W-1", "water", 300, 300),
        _ll_asset("B-1", "building", 520, 520, geom=box(500, 500, 540, 540)),
    ]
    return AssetResolverService(assets, config=MatchingConfig())


def test_correct_road_asset_matching():
    # Far from R-2, close to R-1? Let's use single-road setup for unambiguous CONFIRMED match
    r = AssetResolverService(
        [_ll_asset("R-1", "road", 50, 0, geom=LineString([(0, 0), (100, 0)]))],
        config=MatchingConfig(),
    )
    lon, lat = to_ll(50, 12)
    res = r.resolve(latitude=lat, longitude=lon, issue_category="pothole", gps_accuracy_m=8.0)
    assert res.matching_status == "CONFIRMED"
    assert res.matched_asset_id == "R-1"
    assert 11.0 <= res.distance_m <= 13.0
    assert res.match_confidence > 0.5


def test_drain_report_never_matches_streetlight():
    # Only streetlight exists near (5000, 5000); drain is far away
    r = AssetResolverService([_ll_asset("L-ONLY", "streetlight", 5000, 5000)], config=MatchingConfig())
    lon, lat = to_ll(5001, 5001)
    res = r.resolve(latitude=lat, longitude=lon, issue_category="drain_blockage", gps_accuracy_m=5.0)
    assert res.matching_status == "NO_MATCH"
    assert res.matched_asset_id is None


def test_asset_matching_radius_enforcement():
    r = AssetResolverService(
        [
            _ll_asset("R-1", "road", 50, 0, geom=LineString([(0, 0), (100, 0)])),
            _ll_asset("D-1", "drain", 50, 500, geom=LineString([(0, 500), (100, 500)])),
        ],
        config=MatchingConfig(),
    )
    # 35 m from road (> 30 m threshold) -> NO_MATCH
    lon_far_road, lat_far_road = to_ll(50, 35)
    res_road = r.resolve(latitude=lat_far_road, longitude=lon_far_road, issue_category="pothole", gps_accuracy_m=8.0)
    assert res_road.matching_status == "NO_MATCH"

    # 85 m from drain (<= 100 m threshold) -> CONFIRMED
    lon_ok_drain, lat_ok_drain = to_ll(50, 585)
    res_drain = r.resolve(latitude=lat_ok_drain, longitude=lon_ok_drain, issue_category="drain_blockage", gps_accuracy_m=8.0)
    assert res_drain.matching_status == "CONFIRMED"
    assert res_drain.matched_asset_id == "D-1"


def test_ambiguous_multi_candidate_matching():
    res_svc = _resolver()
    lon, lat = to_ll(50, 2)  # 2m from R-1 and 2m from R-2
    res = res_svc.resolve(latitude=lat, longitude=lon, issue_category="pothole", gps_accuracy_m=6.0)
    assert res.matching_status == "NEEDS_VERIFICATION"
    assert len(res.candidate_assets) >= 2
    assert {c.asset_id for c in res.candidate_assets[:2]} == {"R-1", "R-2"}


def test_unmatched_report_provisional_gate():
    r = AssetResolverService([_ll_asset("R-1", "road", 0, 0)], config=MatchingConfig())
    lon, lat = to_ll(1000, 1000)
    good_gps = r.resolve(latitude=lat, longitude=lon, issue_category="pothole", gps_accuracy_m=10.0, ward_known=True)
    assert good_gps.matching_status == "NO_MATCH"
    assert good_gps.should_create_provisional is True

    bad_gps = r.resolve(latitude=lat, longitude=lon, issue_category="pothole", gps_accuracy_m=120.0, ward_known=True)
    assert bad_gps.matching_status == "NO_MATCH"
    assert bad_gps.should_create_provisional is False
