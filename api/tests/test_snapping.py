from shapely.geometry import LineString, Point, box

from app.engine.snapping import AssetIndex, find_case

ASSETS = [
    {"id": "R-1", "type": "road", "_geom": LineString([(0, 0), (100, 0)])},
    {"id": "D-1", "type": "drain", "_geom": LineString([(0, 50), (100, 50)])},
    {"id": "L-1", "type": "streetlight", "_geom": Point(0, 0)},
    {"id": "L-2", "type": "streetlight", "_geom": Point(35, 0)},
    {"id": "B-1", "type": "building", "_geom": box(200, 200, 240, 240)},
]
IDX = AssetIndex(ASSETS)


def test_road_radius_30m():
    assert IDX.snap(50, 20, "pothole").asset_id == "R-1"
    assert IDX.snap(50, -45, "pothole").asset_id is None


def test_drain_radius_100m():
    assert IDX.snap(50, 140, "drain_blockage").asset_id == "D-1"
    assert IDX.snap(50, 160, "drain_blockage").asset_id is None


def test_nearest_pole():
    assert IDX.snap(30, 5, "streetlight_out").asset_id == "L-2"


def test_building_containment():
    assert IDX.snap(220, 220, "building_damage").asset_id == "B-1"
    assert IDX.snap(400, 400, "building_damage").asset_id is None


def test_case_clustering_window():
    cases = [{"id": "C-1", "asset_id": "D-1", "category": "drain_blockage", "last_age_h": 24 * 10, "status": "open"},
             {"id": "C-2", "asset_id": "D-1", "category": "drain_blockage", "last_age_h": 24 * 40, "status": "open"}]
    assert find_case(cases, "D-1", "drain_blockage", 0)["id"] == "C-1"
    assert find_case(cases[1:], "D-1", "drain_blockage", 0) is None
    assert find_case(cases, "D-1", "pothole", 0) is None
