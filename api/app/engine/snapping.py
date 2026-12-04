"""F1 — Report-to-Asset Resolver and case clustering.

A report snaps to a specific asset of the category's type within a
type-specific radius (road 30 m, drain 100 m, nearest pole, water 50 m,
building = containing footprint). If nothing qualifies, the caller creates a
provisional asset.
"""
from __future__ import annotations

from dataclasses import dataclass

from shapely.geometry import Point
from shapely.strtree import STRtree

from .constants import CATEGORIES

CASE_WINDOW_DAYS = 30


@dataclass
class Snap:
    asset_id: str | None
    distance_m: float | None
    radius_m: float
    rule: str


class AssetIndex:
    def __init__(self, assets: list[dict]):
        """assets: dicts with 'id', 'type' and '_geom' (metric shapely geometry)."""
        self.by_type: dict[str, tuple[STRtree, list[dict]]] = {}
        groups: dict[str, list[dict]] = {}
        for a in assets:
            groups.setdefault(a["type"], []).append(a)
        for t, items in groups.items():
            self.by_type[t] = (STRtree([a["_geom"] for a in items]), items)

    def snap(self, x: float, y: float, category: str) -> Snap:
        cfg = CATEGORIES[category]
        t, radius = cfg["type"], cfg["radius"]
        p = Point(x, y)
        if t not in self.by_type:
            return Snap(None, None, radius, "no assets of this type")
        tree, items = self.by_type[t]
        if t == "building":
            for i in tree.query(p, predicate="intersects"):
                return Snap(items[i]["id"], 0.0, 0, "containing footprint")
            # a few metres of GPS slack outside the wall
            i = tree.nearest(p)
            d = items[i]["_geom"].distance(p)
            if d <= 15:
                return Snap(items[i]["id"], round(d, 1), 15, "footprint within 15 m")
            return Snap(None, round(d, 1), 0, "no containing footprint")
        i = tree.nearest(p)
        d = items[i]["_geom"].distance(p)
        rule = "nearest pole" if t == "streetlight" else f"within {radius} m"
        if d <= radius:
            return Snap(items[i]["id"], round(d, 1), radius, rule)
        return Snap(None, round(d, 1), radius, f"nearest {t} is {d:.0f} m away")


def find_case(cases: list[dict], asset_id: str, category: str, now_h: float) -> dict | None:
    """Same asset + same category + last report within 30 days -> same case.

    cases carry 'asset_id', 'category', 'last_age_h' (hours since last report, relative to now)
    and 'status'.
    """
    best = None
    for c in cases:
        if c["asset_id"] != asset_id or c["category"] != category or c.get("status") == "closed":
            continue
        if c["last_age_h"] <= CASE_WINDOW_DAYS * 24:
            if best is None or c["last_age_h"] < best["last_age_h"]:
                best = c
    return best
