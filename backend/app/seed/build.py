"""Build the committed seed layer from OSM geography + a deterministic synthetic layer.

    cd backend && python -m app.seed.build

Inputs : data/seed/osm/*.geojson (from data/scripts/fetch_osm.py)
Outputs: data/seed/{zones,assets,pois,flood}.geojson, data/seed/reports.json, data/seed/meta.json

Everything random uses numpy's Generator(PCG64(42)) so repeated builds are byte-identical.
"""
from __future__ import annotations

import json
import math
from collections import defaultdict
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, MultiLineString, MultiPoint, Point, Polygon, box
from shapely.ops import substring, unary_union, voronoi_diagram
from shapely.strtree import STRtree

from app.engine.constants import (
    DESIGN_LIFE, ROAD_CLASS_USAGE, TYPE_PREFIX,
)
from app.engine.geo import geojson_to_m, m_to_geojson, to_ll, to_m

ROOT = Path(__file__).resolve().parents[3]
SEED = ROOT / "data" / "seed"
OSM = SEED / "osm"
SEED_VALUE = 42
TODAY_YEAR = 2026

# Approximate centres of the demo zones (not official ward boundaries).
ZONES = [
    ("Z-PUM", "Pumpwell", 12.8705, 74.8660),
    ("Z-KAN", "Kankanady", 12.8720, 74.8560),
    ("Z-HAM", "Hampankatta", 12.8690, 74.8430),
    ("Z-KOD", "Kodialbail", 12.8800, 74.8450),
    ("Z-KUD", "Kudroli", 12.8775, 74.8335),
    ("Z-URW", "Urwa", 12.8925, 74.8370),
    ("Z-BIK", "Bikarnakatte", 12.8875, 74.8610),
    ("Z-KOT", "Kottara", 12.9035, 74.8420),
]
ZONE_RADIUS_M = 1150

# Flood-prone pockets (synthetic, placed on junctions known to flood).
FLOOD = [
    ("Pumpwell junction", 12.8708, 74.8652, 380),
    ("Kottara Chowki", 12.9040, 74.8405, 360),
    ("Kudroli low-lying lanes", 12.8770, 74.8320, 420),
    ("Bikarnakatte dip", 12.8858, 74.8640, 240),
]

# How readily residents of each zone report problems (1 = typical).
COMPLAINT_PROPENSITY = {
    "Z-PUM": 1.0, "Z-KAN": 1.0, "Z-HAM": 1.1, "Z-KOD": 4.5,
    "Z-KUD": 0.08, "Z-URW": 0.7, "Z-BIK": 0.9, "Z-KOT": 0.9,
}
# Condition mean by zone (higher = better).
ZONE_CONDITION = {
    "Z-PUM": 58, "Z-KAN": 62, "Z-HAM": 60, "Z-KOD": 74,
    "Z-KUD": 46, "Z-URW": 63, "Z-BIK": 64, "Z-KOT": 60,
}

JOB = {
    # type: (job name, base cost ₹ lakh, cost per condition-deficit, crew-days base, risk reduction)
    "drain": ("Desilting and side-wall repair", 0.35, 0.9, 1.0, 0.85),
    "road": ("Pothole patching and resurfacing", 0.5, 1.8, 1.0, 0.8),
    "streetlight": ("Luminaire, driver and cable replacement", 0.22, 0.25, 0.5, 0.95),
    "water": ("Leak repair and valve replacement", 0.4, 1.6, 1.0, 0.85),
    "building": ("Structural and roof repair", 1.5, 5.0, 2.0, 0.7),
}


def load_fc(name: str) -> list[dict]:
    p = OSM / f"{name}.geojson"
    if not p.exists():
        return []
    return json.loads(p.read_text(encoding="utf-8"))["features"]


def split_line(line: LineString, step: float, min_len: float = 25) -> list[LineString]:
    L = line.length
    if L < min_len:
        return []
    n = max(1, round(L / step))
    seg = L / n
    return [substring(line, i * seg, (i + 1) * seg) for i in range(n)]


def iter_lines(g):
    if isinstance(g, LineString):
        yield g
    elif isinstance(g, MultiLineString):
        yield from g.geoms
    elif hasattr(g, "geoms"):
        for gg in g.geoms:
            yield from iter_lines(gg)


def main() -> None:
    rng = np.random.Generator(np.random.PCG64(SEED_VALUE))

    # ---------------------------------------------------------------- zones
    centres = {zid: Point(*to_m(lon, lat)) for zid, _, lat, lon in ZONES}
    hull = unary_union([c.buffer(ZONE_RADIUS_M, 32) for c in centres.values()])
    vor = voronoi_diagram(MultiPoint(list(centres.values())), envelope=hull.envelope.buffer(2000))
    zones = []
    for zid, name, lat, lon in ZONES:
        cell = next(p for p in vor.geoms if p.contains(centres[zid]))
        poly = cell.intersection(hull).simplify(2)
        zones.append({"id": zid, "name": name, "geom": poly})
    zone_tree = STRtree([z["geom"] for z in zones])
    study = unary_union([z["geom"] for z in zones])

    def zone_of(g) -> str | None:
        p = g.representative_point() if not isinstance(g, Point) else g
        for i in zone_tree.query(p):
            if zones[i]["geom"].contains(p):
                return zones[i]["id"]
        return None

    flood_polys = [(name, Point(*to_m(lon, lat)).buffer(r, 32)) for name, lat, lon, r in FLOOD]
    flood_union = unary_union([p for _, p in flood_polys])

    # ---------------------------------------------------------------- POIs
    pois = []
    seen = set()
    for f in load_fc("pois"):
        t = f["properties"]
        kind = None
        a = t.get("amenity", "")
        if a in ("hospital", "clinic") or t.get("healthcare") == "hospital":
            kind = "hospital"
        elif a in ("school", "college", "university", "kindergarten"):
            kind = "school"
        elif a == "marketplace" or t.get("shop") in ("mall", "supermarket"):
            kind = "market"
        if not kind:
            continue
        g = geojson_to_m(f["geometry"])
        p = g.centroid if not isinstance(g, Point) else g
        if not study.buffer(250).contains(p):
            continue
        key = (kind, round(p.x / 20), round(p.y / 20))
        if key in seen:
            continue
        seen.add(key)
        nm = t.get("name") or t.get("name:en") or {"hospital": "Hospital", "school": "School", "market": "Market"}[kind]
        pois.append({"kind": kind, "name": nm, "geom": p})
    # Public buildings also count as sensitive facilities.
    for f in load_fc("buildings"):
        t = f["properties"]
        b = t.get("building", "")
        a = t.get("amenity", "")
        kind = "hospital" if "hospital" in (a, b) or a == "clinic" else "school" if a in ("school", "college") or b in ("school", "college", "university") else None
        if kind and t.get("name"):
            g = geojson_to_m(f["geometry"]).centroid
            key = (kind, round(g.x / 20), round(g.y / 20))
            if key not in seen and study.buffer(250).contains(g):
                seen.add(key)
                pois.append({"kind": kind, "name": t["name"], "geom": g})
    poi_trees = {}
    for kind in ("hospital", "school", "market"):
        items = [p for p in pois if p["kind"] == kind]
        poi_trees[kind] = (STRtree([p["geom"] for p in items]) if items else None, items)

    def nearest_poi(g, kind):
        tree, items = poi_trees[kind]
        if tree is None:
            return None, None
        i = tree.nearest(g)
        return items[i], items[i]["geom"].distance(g)

    # ---------------------------------------------------------------- assets
    assets: list[dict] = []

    def add(atype: str, geom, **props):
        assets.append({"type": atype, "geom": geom, **props})

    roads_src = []
    for f in load_fc("roads"):
        t = f["properties"]
        g = geojson_to_m(f["geometry"])
        if not isinstance(g, LineString):
            continue
        clipped = g.intersection(study)
        for line in iter_lines(clipped):
            roads_src.append((line, t.get("highway", "residential"), t.get("name") or t.get("ref") or ""))

    for line, cls, name in roads_src:
        for seg in split_line(line, 100):
            add("road", seg, road_class=cls, street=name)

    # Drains: OSM waterways where tagged, plus roadside drains along major roads.
    for f in load_fc("waterways"):
        t = f["properties"]
        g = geojson_to_m(f["geometry"])
        for line in iter_lines(g.intersection(study)):
            for seg in split_line(line, 100):
                add("drain", seg, drain_kind=t.get("waterway", "drain"), street=t.get("name", ""), source="osm")
    major = {"trunk", "primary", "secondary", "tertiary"}
    for line, cls, name in roads_src:
        if cls not in major:
            continue
        try:
            off = line.offset_curve(9)
        except Exception:  # noqa: BLE001
            continue
        for l2 in iter_lines(off):
            for seg in split_line(l2, 100, min_len=40):
                add("drain", seg, drain_kind="roadside", street=name, road_class=cls, source="generated")

    # Water lines: along collector and larger roads, offset to the other side.
    for line, cls, name in roads_src:
        if cls not in {"trunk", "primary", "secondary", "tertiary", "unclassified"}:
            continue
        try:
            off = line.offset_curve(-6)
        except Exception:  # noqa: BLE001
            continue
        for l2 in iter_lines(off):
            for seg in split_line(l2, 120, min_len=40):
                add("water", seg, street=name, road_class=cls, source="generated")

    # Streetlights: OSM where tagged, else a pole every 35 m on arterial roads.
    osm_lamps = [geojson_to_m(f["geometry"]) for f in load_fc("lamps")]
    osm_lamps = [p for p in osm_lamps if study.contains(p)]
    for p in osm_lamps:
        add("streetlight", p, source="osm")
    lamp_tree = STRtree(osm_lamps) if osm_lamps else None
    for line, cls, name in roads_src:
        if cls not in {"trunk", "primary", "secondary"}:
            continue
        try:
            off = line.offset_curve(7)
        except Exception:  # noqa: BLE001
            continue
        for l2 in iter_lines(off):
            d = 17.5
            while d < l2.length:
                p = l2.interpolate(d)
                if lamp_tree is None or not len(lamp_tree.query(p.buffer(15))):
                    add("streetlight", p, source="generated", street=name, road_class=cls)
                d += 35
    # Deduplicate poles closer than 12 m (overlapping road ways).
    kept, pts = [], []
    for a in assets:
        if a["type"] != "streetlight":
            kept.append(a)
            continue
        if pts:
            t = STRtree(pts)
            if len(t.query(a["geom"].buffer(12))):
                continue
        pts.append(a["geom"])
        kept.append(a)
    assets = kept

    # Public buildings: footprints from OSM.
    for f in load_fc("buildings"):
        t = f["properties"]
        g = geojson_to_m(f["geometry"])
        if not isinstance(g, Polygon) or not study.contains(g.centroid):
            continue
        if g.area < 120:
            continue
        b = t.get("building", "yes")
        a = t.get("amenity", "")
        kind = a or b
        add("building", g.simplify(0.5), building_kind=kind, street=t.get("name") or "")

    # Drop anything not in a zone; assign zone + static exposure factors.
    out = []
    for a in assets:
        z = zone_of(a["geom"])
        if not z:
            continue
        a["zone"] = z
        out.append(a)
    assets = out

    # Deterministic ordering: by type, then zone centre distance, then coordinates.
    def sort_key(a):
        c = a["geom"].centroid if not isinstance(a["geom"], Point) else a["geom"]
        return (a["type"], a["zone"], round(c.y, 1), round(c.x, 1))

    assets.sort(key=sort_key)

    counters = defaultdict(int)
    for a in assets:
        counters[a["type"]] += 1
        a["id"] = f"{TYPE_PREFIX[a['type']]}-{counters[a['type']]:02d}" if a["type"] == "drain" and counters[a["type"]] < 100 else f"{TYPE_PREFIX[a['type']]}-{counters[a['type']]}"

    # ------------------------------------------------- exposure + synthetic layer
    for a in assets:
        g = a["geom"]
        c = g.centroid if not isinstance(g, Point) else g
        for kind in ("hospital", "school", "market"):
            p, d = nearest_poi(g, kind)
            a[f"near_{kind}_m"] = round(d) if d is not None else None
            a[f"near_{kind}_name"] = p["name"] if p else None
        a["flood_zone"] = bool(flood_union.intersects(g))
        a["flood_name"] = next((n for n, fp in flood_polys if fp.intersects(g)), None)
        a["length_m"] = round(g.length) if a["type"] in ("road", "drain", "water") else None
        a["area_m2"] = round(g.area) if a["type"] == "building" else None
        cls = a.get("road_class")
        if a["type"] == "road":
            usage = ROAD_CLASS_USAGE.get(cls, 0.3)
        elif a["type"] == "streetlight":
            # one pole lights ~35 m of street, a third of a 100 m road segment
            usage = ROAD_CLASS_USAGE.get(cls, 0.45) * 0.35 + 0.05
        elif a["type"] in ("drain", "water"):
            usage = ROAD_CLASS_USAGE.get(cls, 0.45) * 0.9 + 0.1
        else:
            bk = a.get("building_kind", "")
            usage = 1.0 if "hospital" in bk or bk == "clinic" else 0.9 if bk in ("school", "college", "university") else 0.85 if bk in ("marketplace", "commercial") else 0.6
        a["usage"] = round(min(1.0, usage), 3)
        a["population_served"] = int(800 + usage * 14000 * (0.7 + 0.6 * rng.random()))

        zc = ZONE_CONDITION[a["zone"]]
        mean = zc - (6 if a["flood_zone"] and a["type"] in ("drain", "road") else 0)
        if a["zone"] == "Z-KUD" and a["type"] == "drain":
            mean = 24
        cond = float(np.clip(rng.normal(mean, 17), 4, 99))
        a["condition"] = round(cond)
        life = DESIGN_LIFE[a["type"]]
        age = int(np.clip(rng.normal(life * (1.15 - cond / 100), life * 0.25), 1, life * 2.2))
        a["install_year"] = TODAY_YEAR - age
        a["design_life_years"] = life
        a["last_inspection_days"] = int(np.clip(rng.gamma(2.2, 140), 14, 1400))
        a["past_failures"] = int(rng.poisson(max(0.2, (100 - cond) / 30)))
        name, base, per, crew, rr = JOB[a["type"]]
        deficit = (100 - cond) / 100
        size = (a["length_m"] or 100) / 100 if a["type"] in ("road", "drain", "water") else (a["area_m2"] or 600) / 600 if a["type"] == "building" else 1
        size = min(size, 2.5)
        cost_lakh = (base + per * deficit * (0.7 + 0.6 * rng.random())) * (0.6 + 0.4 * size)
        a["job"] = name
        a["cost_inr"] = int(round(cost_lakh * 100000, -3))
        a["crew_days"] = round(max(0.5, crew * (0.5 + deficit * 0.9) * (0.7 + 0.3 * size)) * 4) / 4
        a["risk_reduction"] = rr

    by_id = {a["id"]: a for a in assets}

    # ---------------------------------------------------------- seeded stories
    pum = Point(*to_m(74.8652, 12.8708))
    pum_flood = next(fp for n, fp in flood_polys if n.startswith("Pumpwell"))
    drains_pum = [a for a in assets if a["type"] == "drain" and a["zone"] == "Z-PUM" and a["geom"].intersects(pum_flood)]
    if not drains_pum:
        drains_pum = [a for a in assets if a["type"] == "drain"]

    def drain_score(a):
        h = a["near_hospital_m"] if a["near_hospital_m"] is not None else 9999
        return (0 if h <= 200 else 1, a["geom"].distance(pum) + 0.3 * h)

    d14 = min(drains_pum, key=drain_score)
    # Swap identifiers so this reach is D-14.
    other = by_id.get("D-14")
    if other is not None and other is not d14:
        other["id"], d14["id"] = d14["id"], "D-14"
    else:
        d14["id"] = "D-14"
    d14.update(condition=15, install_year=1989, past_failures=3, last_inspection_days=300,
               drain_kind="roadside", story="d14")
    d14["cost_inr"] = 120000
    d14["crew_days"] = 1.5
    d14["road_class"] = d14.get("road_class") or "primary"
    d14["usage"] = max(d14["usage"], 0.92)
    d14["population_served"] = 21400

    # Baseline #1: arterial road segment near Wenlock/Hampankatta hospital, badly broken.
    ham_roads = [a for a in assets if a["type"] == "road" and a["zone"] == "Z-HAM" and a.get("road_class") in ("primary", "secondary", "trunk")]
    ham_roads = ham_roads or [a for a in assets if a["type"] == "road" and a["zone"] == "Z-HAM"]
    hroad = min(ham_roads, key=lambda a: (a["near_hospital_m"] or 9999))
    hroad.update(condition=6, past_failures=6, last_inspection_days=610, story="hampankatta_road")
    hroad["install_year"] = TODAY_YEAR - 19
    hroad["usage"] = 1.0
    hroad["cost_inr"] = 260000
    hroad["crew_days"] = 2.0

    # Baseline #1: Kottara Chowki arterial carriageway in the flood pocket, broken and much reported.
    # It is less rain-sensitive than a drain (0.7 vs 1.0), so heavy rain lifts D-14 above it.
    kot_flood = next(fp for n, fp in flood_polys if n.startswith("Kottara"))
    kot_roads = [a for a in assets if a["type"] == "road" and a["geom"].intersects(kot_flood)
                 and a.get("road_class") in ("trunk", "primary", "secondary")]
    kot_roads = kot_roads or [a for a in assets if a["type"] == "road" and a["geom"].intersects(kot_flood)]
    kroad = min(kot_roads, key=lambda a: (-ROAD_CLASS_USAGE.get(a.get("road_class"), 0.3),
                                         min(v for v in (a["near_hospital_m"], a["near_school_m"], 9999) if v is not None)))
    kroad.update(condition=4, past_failures=6, last_inspection_days=540, story="kottara_road", usage=1.0)
    kroad["install_year"] = TODAY_YEAR - 21
    kroad["cost_inr"] = 240000
    kroad["crew_days"] = 2.0

    # Silent ward: Kudroli drains are the worst in the city (already biased) — make a few critical.
    kud_drains = sorted([a for a in assets if a["type"] == "drain" and a["zone"] == "Z-KUD"], key=lambda a: a["condition"])
    for i, a in enumerate(kud_drains[:8]):
        a["condition"] = 7 + i * 2
        a["past_failures"] = max(a["past_failures"], 3)
        a["last_inspection_days"] = max(a["last_inspection_days"], 700)
        a["story"] = "kudroli_silent"

    # Loud ward: Kodialbail assets mostly fine; reports will be numerous but minor.

    # Spam target: a healthy streetlight in Kankanady.
    kan_lights = [a for a in assets if a["type"] == "streetlight" and a["zone"] == "Z-KAN"]
    spam_light = sorted(kan_lights, key=lambda a: (a["geom"].y, a["geom"].x))[len(kan_lights) // 2]
    spam_light.update(condition=92, past_failures=0, last_inspection_days=40, story="spam_target",
                      install_year=TODAY_YEAR - 3)

    # ---------------------------------------------------------- citizen reports
    reports = []
    rep_pool = [f"rp-{i:04d}" for i in range(260)]
    repeat_valid = set(rep_pool[:70])  # residents with a track record of valid reports

    def phash(i: int) -> str:
        return f"{int(rng.integers(0, 2**63)):016x}"

    def jitter(a, max_m):
        g = a["geom"]
        base = g.interpolate(rng.random(), normalized=True) if not isinstance(g, (Point, Polygon)) else (g.centroid if isinstance(g, Polygon) else g)
        ang = rng.random() * 2 * math.pi
        r = rng.random() * max_m
        return base.x + r * math.cos(ang), base.y + r * math.sin(ang)

    cat_for = {"road": "pothole", "drain": "drain_blockage", "streetlight": "streetlight_out", "water": "water_leak", "building": "building_damage"}
    severity_from_cond = lambda c: float(np.clip(5 - c / 22 + rng.normal(0, 0.4), 1, 5))

    def add_report(a, age_h, *, reporter=None, accuracy=None, dup_of=None, photo=True, sev=None, conf=None, note="", spam=False, jitter_m=None):
        x, y = jitter(a, jitter_m if jitter_m is not None else (12 if a["type"] in ("road", "water") else 25 if a["type"] == "streetlight" else 40))
        lon, lat = to_ll(x, y)
        rid = reporter or rep_pool[int(rng.integers(0, len(rep_pool)))]
        reports.append({
            "seed_id": f"S-{len(reports) + 1:04d}",
            "asset_id": a["id"],
            "category": cat_for[a["type"]],
            "lon": round(lon, 6), "lat": round(lat, 6),
            "gps_accuracy_m": accuracy if accuracy is not None else int(np.clip(rng.gamma(2, 6), 3, 80)),
            "photo": photo,
            "phash": dup_of or (phash(0) if photo else None),
            "severity": round(sev if sev is not None else severity_from_cond(a["condition"]), 2),
            "severity_conf": round(conf if conf is not None else float(np.clip(rng.normal(0.72, 0.1), 0.35, 0.95)), 2),
            "reporter": rid,
            "reporter_valid_reports": (int(rng.integers(2, 9)) if rid in repeat_valid else 0),
            "reporter_flagged": False,
            "age_hours": round(float(age_h), 2),
            "note": note,
            "spam": spam,
        })

    # Background reports: weighted by condition deficit and zone propensity.
    cand = [a for a in assets if a.get("story") is None]  # stories get their own reports
    w = np.array([((100 - a["condition"]) / 100) ** 2 * COMPLAINT_PROPENSITY[a["zone"]] * (1.6 if a["type"] in ("road", "streetlight") else 1.0) for a in cand])
    w = w / w.sum()
    n_bg = 300
    picks = rng.choice(len(cand), size=n_bg, p=w, replace=True)
    for idx in picks:
        a = cand[idx]
        add_report(a, rng.uniform(1, 60 * 24))
        # ~15 % are repeat uploads of the same photo by the same person
        if rng.random() < 0.15:
            r0 = reports[-1]
            add_report(a, max(0.5, r0["age_hours"] - rng.uniform(0.2, 30)), reporter=r0["reporter"], dup_of=r0["phash"])

    # Kodialbail loud ward: many reports about minor issues on mostly sound assets.
    kod = [a for a in assets if a["zone"] == "Z-KOD" and a["type"] in ("road", "streetlight") and a["condition"] >= 55 and a.get("story") is None]
    kod.sort(key=lambda a: a["id"])
    kod_pick = rng.choice(len(kod), size=min(len(kod), 26), replace=False)
    for k in kod_pick:
        a = kod[k]
        for _ in range(int(rng.integers(2, 5))):
            add_report(a, rng.uniform(1, 55 * 24), sev=float(rng.uniform(1.2, 2.3)), note="")

    # D-14: 11 corroborating, well-evidenced reports.
    for i in range(11):
        add_report(d14, 2 + i * 31 + rng.uniform(0, 20), reporter=rep_pool[5 + i * 3] if i % 2 == 0 else None,
                   accuracy=int(rng.integers(4, 14)), sev=float(rng.uniform(4.1, 4.9)), conf=float(rng.uniform(0.74, 0.9)),
                   note="Water stands knee-deep after evening showers" if i == 0 else "", jitter_m=30)
    # Kottara Chowki road: 10 reports.
    for i in range(10):
        add_report(kroad, 3 + i * 40 + rng.uniform(0, 25), accuracy=int(rng.integers(4, 15)),
                   sev=float(rng.uniform(4.2, 4.9)), conf=float(rng.uniform(0.72, 0.9)), jitter_m=10)
    # Hampankatta road: 9 reports.
    for i in range(9):
        add_report(hroad, 5 + i * 50 + rng.uniform(0, 30), accuracy=int(rng.integers(4, 15)),
                   sev=float(rng.uniform(4.0, 4.8)), conf=float(rng.uniform(0.7, 0.88)), jitter_m=10)
    # Kudroli: only 2 reports across the whole zone's drains.
    for a in kud_drains[:2]:
        add_report(a, rng.uniform(200, 900), sev=4.2, conf=0.78)

    # Spam cluster: 30 near-identical reports on a healthy streetlight within 25 minutes.
    spam_hash = phash(0)
    t0 = rng.uniform(30, 40)
    for i in range(30):
        add_report(spam_light, t0 + i * (25 / 60 / 30), reporter=f"rx-{i:03d}", accuracy=int(rng.integers(90, 160)),
                   dup_of=spam_hash, sev=1.3, conf=0.3, spam=True, jitter_m=60)
    # Two of the spam reporters were flagged before.
    for r in reports[-30:][:6]:
        r["reporter_flagged"] = True

    # ---------------------------------------------------------- write outputs
    def feat(a):
        props = {k: v for k, v in a.items() if k != "geom"}
        return {"type": "Feature", "id": a["id"], "properties": props, "geometry": m_to_geojson(a["geom"])}

    assets.sort(key=lambda a: (a["type"], len(a["id"]), a["id"]))
    SEED.mkdir(parents=True, exist_ok=True)
    (SEED / "assets.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [feat(a) for a in assets]}, separators=(",", ":")), encoding="utf-8")
    (SEED / "zones.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "id": z["id"], "properties": {"id": z["id"], "name": z["name"],
          "area_km2": round(z["geom"].area / 1e6, 3)}, "geometry": m_to_geojson(z["geom"])} for z in zones]}, separators=(",", ":")), encoding="utf-8")
    (SEED / "pois.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"kind": p["kind"], "name": p["name"]}, "geometry": m_to_geojson(p["geom"])} for p in pois]}, separators=(",", ":")), encoding="utf-8")
    (SEED / "flood.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"name": n}, "geometry": m_to_geojson(fp.simplify(3))} for n, fp in flood_polys]}, separators=(",", ":")), encoding="utf-8")
    (SEED / "reports.json").write_text(json.dumps(reports, separators=(",", ":")), encoding="utf-8")
    counts = defaultdict(int)
    for a in assets:
        counts[a["type"]] += 1
    meta = {"seed": SEED_VALUE, "assets": dict(counts), "reports": len(reports), "pois": len(pois),
            "stories": {"d14": d14["id"], "hampankatta_road": hroad["id"], "kottara_road": kroad["id"], "spam_light": spam_light["id"],
                        "kudroli_drains": [a["id"] for a in kud_drains[:8]]}}
    (SEED / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
