"""Local metric projection for Mangaluru.

An equirectangular projection around the city centre is accurate to well under
0.1 % across the ~6 km demo area, which is far below GPS error. It keeps the
engine free of a pyproj dependency.
"""
from __future__ import annotations

import math

import numpy as np
import shapely
from shapely.geometry import mapping, shape

LON0, LAT0 = 74.85, 12.885
KX = 111_320.0 * math.cos(math.radians(LAT0))  # metres per degree lon
KY = 110_574.0  # metres per degree lat


def to_m(lon: float, lat: float) -> tuple[float, float]:
    return (lon - LON0) * KX, (lat - LAT0) * KY


def to_ll(x: float, y: float) -> tuple[float, float]:
    return x / KX + LON0, y / KY + LAT0


def _fwd(x, y, z=None):
    return (x - LON0) * KX, (y - LAT0) * KY


def _inv(x, y, z=None):
    return x / KX + LON0, y / KY + LAT0


def geom_to_m(g):
    return shapely.transform(g, lambda c: np.column_stack(((c[:, 0] - LON0) * KX, (c[:, 1] - LAT0) * KY)))


def geom_to_ll(g):
    return shapely.transform(g, lambda c: np.column_stack((c[:, 0] / KX + LON0, c[:, 1] / KY + LAT0)))


def geojson_to_m(geojson: dict):
    return geom_to_m(shape(geojson))


def m_to_geojson(g, ndigits: int = 6) -> dict:
    gj = mapping(geom_to_ll(g))
    return _round(gj, ndigits)


def _round(obj, nd):
    if isinstance(obj, float):
        return round(obj, nd)
    if isinstance(obj, (list, tuple)):
        return [_round(o, nd) for o in obj]
    if isinstance(obj, dict):
        return {k: _round(v, nd) for k, v in obj.items()}
    return obj
