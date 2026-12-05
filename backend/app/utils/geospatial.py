"""Geospatial helpers: WGS84 Haversine distance, Shapely metric projection, and geometry distance."""
from __future__ import annotations

import math
from typing import Any

from shapely.geometry import Point, shape

from app.engine.geo import geom_to_m, to_ll, to_m

EARTH_RADIUS_M = 6_371_000.0


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in metres between two WGS84 (lat, lon) points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlmb / 2.0) ** 2
    return 2.0 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def point_to_asset_distance_m(lat: float, lon: float, asset: dict[str, Any]) -> float:
    """Accurate distance in metres from a WGS84 point to a point/line/polygon asset."""
    if "_geom" in asset and asset["_geom"] is not None:
        px, py = to_m(lon, lat)
        return float(asset["_geom"].distance(Point(px, py)))
    if "_geojson" in asset and asset["_geojson"] is not None:
        px, py = to_m(lon, lat)
        return float(geom_to_m(shape(asset["_geojson"])).distance(Point(px, py)))
    alat = asset.get("latitude") if asset.get("latitude") is not None else asset.get("lat")
    alon = asset.get("longitude") if asset.get("longitude") is not None else asset.get("lon")
    if alat is not None and alon is not None:
        return haversine_m(lat, lon, float(alat), float(alon))
    raise ValueError(f"Asset {asset.get('id', '?')} has no coordinates or geometry")


def asset_centroid_ll(asset: dict[str, Any]) -> tuple[float, float]:
    """Return (lon, lat) representative coordinates for any asset dictionary."""
    if asset.get("longitude") is not None and asset.get("latitude") is not None:
        return float(asset["longitude"]), float(asset["latitude"])
    if asset.get("lon") is not None and asset.get("lat") is not None:
        return float(asset["lon"]), float(asset["lat"])
    geom = asset.get("_geom")
    if geom is not None:
        pt = geom if isinstance(geom, Point) else (
            geom.interpolate(0.5, normalized=True) if geom.geom_type == "LineString" else geom.centroid
        )
        return to_ll(pt.x, pt.y)
    gj = asset.get("_geojson")
    if gj is not None:
        s = shape(gj)
        pt = s if isinstance(s, Point) else (
            s.interpolate(0.5, normalized=True) if s.geom_type == "LineString" else s.centroid
        )
        return float(pt.x), float(pt.y)
    raise ValueError(f"Asset {asset.get('id', '?')} has no coordinates")
