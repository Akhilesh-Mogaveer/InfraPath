"""Fetch OpenStreetMap geography for the InfraPath demo zones in Mangaluru.

Run once (needs network); the output in data/seed/osm/ is committed so the app
never calls Overpass at runtime.

    python data/scripts/fetch_osm.py
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "seed" / "osm"

# south, west, north, east — covers the eight demo zones
BBOX = (12.858, 74.826, 12.912, 74.876)

MIRRORS = [
    # tried in order; the main OSM API is the fallback below
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

QUERIES = {
    "roads": """
      way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|trunk_link|primary_link|secondary_link|tertiary_link)$"]({bbox});
    """,
    "waterways": """
      way["waterway"~"^(drain|ditch|canal|stream)$"]({bbox});
    """,
    "lamps": """
      node["highway"="street_lamp"]({bbox});
    """,
    "pois": """
      nwr["amenity"~"^(school|college|hospital|clinic|marketplace|university|kindergarten)$"]({bbox});
      nwr["healthcare"="hospital"]({bbox});
      nwr["shop"~"^(mall|supermarket)$"]({bbox});
    """,
    "buildings": """
      way["building"~"^(school|hospital|public|government|civic|college|university|commercial|train_station|transportation)$"]({bbox});
      way["building"]["amenity"~"^(school|college|hospital|clinic|marketplace|townhall|police|library|community_centre|bus_station)$"]({bbox});
    """,
}


def run_query(body: str) -> dict:
    bbox = ",".join(str(v) for v in BBOX)
    q = f"[out:json][timeout:120];({body.format(bbox=bbox)});out geom tags;"
    last = None
    for url in MIRRORS:
        for attempt in range(2):
            try:
                r = httpx.post(url, data={"data": q}, timeout=150,
                               headers={"User-Agent": "infrapath-hackathon-seed/1.0"})
                if r.status_code == 200:
                    return r.json()
                last = f"{url} -> HTTP {r.status_code}"
            except Exception as e:  # noqa: BLE001
                last = f"{url} -> {e!r}"
            time.sleep(3)
    raise RuntimeError(f"All Overpass mirrors failed: {last}")


def to_features(osm: dict) -> list[dict]:
    feats = []
    for el in osm.get("elements", []):
        tags = el.get("tags", {})
        if el["type"] == "node":
            geom = {"type": "Point", "coordinates": [el["lon"], el["lat"]]}
        elif el["type"] == "way" and "geometry" in el:
            coords = [[p["lon"], p["lat"]] for p in el["geometry"]]
            if len(coords) >= 4 and coords[0] == coords[-1] and "highway" not in tags and "waterway" not in tags:
                geom = {"type": "Polygon", "coordinates": [coords]}
            else:
                geom = {"type": "LineString", "coordinates": coords}
        elif el["type"] == "relation" and "bounds" in el:
            b = el["bounds"]
            geom = {"type": "Point", "coordinates": [(b["minlon"] + b["maxlon"]) / 2, (b["minlat"] + b["maxlat"]) / 2]}
        else:
            continue
        feats.append({"type": "Feature", "id": f"{el['type']}/{el['id']}",
                      "properties": {"osm_id": f"{el['type']}/{el['id']}", **tags}, "geometry": geom})
    return feats


import re
import xml.etree.ElementTree as ET

OSM_API = "https://api.openstreetmap.org/api/0.6/map"
ROAD_RE = re.compile(r"^(trunk|primary|secondary|tertiary|unclassified|residential|trunk_link|primary_link|secondary_link|tertiary_link)$")


def fetch_via_osm_api() -> dict[str, list[dict]]:
    """Fallback when Overpass is unreachable: tile the bbox over the main OSM API."""
    s, w, n, e = BBOX
    step = 0.01
    nodes: dict[str, tuple[float, float, dict]] = {}
    ways: dict[str, tuple[list[str], dict]] = {}
    lat = s
    while lat < n:
        lon = w
        while lon < e:
            bb = f"{lon:.4f},{lat:.4f},{min(lon + step, e):.4f},{min(lat + step, n):.4f}"
            for attempt in range(3):
                try:
                    r = httpx.get(OSM_API, params={"bbox": bb}, timeout=120,
                                  headers={"User-Agent": "infrapath-hackathon-seed/1.0"})
                    r.raise_for_status()
                    break
                except Exception as ex:  # noqa: BLE001
                    print(f"  tile {bb} retry: {ex!r}")
                    time.sleep(5)
            else:
                raise RuntimeError(f"tile {bb} failed")
            root = ET.fromstring(r.content)
            for nd in root.iter("node"):
                tags = {t.get("k"): t.get("v") for t in nd.iter("tag")}
                nodes[nd.get("id")] = (float(nd.get("lon")), float(nd.get("lat")), tags)
            for wy in root.iter("way"):
                tags = {t.get("k"): t.get("v") for t in wy.iter("tag")}
                ways[wy.get("id")] = ([x.get("ref") for x in wy.iter("nd")], tags)
            print(f"  tile {bb}: {len(nodes)} nodes, {len(ways)} ways so far", flush=True)
            time.sleep(1)
            lon += step
        lat += step

    def way_geom(refs):
        coords = [[nodes[r][0], nodes[r][1]] for r in refs if r in nodes]
        return coords

    out = {k: [] for k in QUERIES}
    for nid, (lon, lat, tags) in nodes.items():
        if not tags:
            continue
        f = {"type": "Feature", "id": f"node/{nid}", "properties": {"osm_id": f"node/{nid}", **tags},
             "geometry": {"type": "Point", "coordinates": [lon, lat]}}
        if tags.get("highway") == "street_lamp":
            out["lamps"].append(f)
        if tags.get("amenity") in ("school", "college", "hospital", "clinic", "marketplace", "university", "kindergarten") \
                or tags.get("healthcare") == "hospital" or tags.get("shop") in ("mall", "supermarket"):
            out["pois"].append(f)
    for wid, (refs, tags) in ways.items():
        coords = way_geom(refs)
        if len(coords) < 2:
            continue
        closed = len(coords) >= 4 and refs[0] == refs[-1]
        base = {"type": "Feature", "id": f"way/{wid}", "properties": {"osm_id": f"way/{wid}", **tags}}
        if ROAD_RE.match(tags.get("highway", "")):
            out["roads"].append({**base, "geometry": {"type": "LineString", "coordinates": coords}})
        elif tags.get("waterway") in ("drain", "ditch", "canal", "stream"):
            out["waterways"].append({**base, "geometry": {"type": "LineString", "coordinates": coords}})
        poly = {**base, "geometry": {"type": "Polygon", "coordinates": [coords]}} if closed else None
        b, a = tags.get("building"), tags.get("amenity", "")
        if poly and b and (b in ("school", "hospital", "public", "government", "civic", "college", "university",
                                 "commercial", "train_station", "transportation")
                           or a in ("school", "college", "hospital", "clinic", "marketplace", "townhall", "police",
                                    "library", "community_centre", "bus_station")):
            out["buildings"].append(poly)
        if poly and (a in ("school", "college", "hospital", "clinic", "marketplace", "university", "kindergarten")
                     or tags.get("healthcare") == "hospital" or tags.get("shop") in ("mall", "supermarket")):
            out["pois"].append(poly)
    return out


def write(name: str, feats: list[dict], source: str) -> None:
    fc = {"type": "FeatureCollection",
          "properties": {"source": f"OpenStreetMap contributors, ODbL ({source})", "bbox": BBOX,
                         "fetched": time.strftime("%Y-%m-%d")},
          "features": feats}
    (OUT / f"{name}.geojson").write_text(json.dumps(fc, separators=(",", ":")), encoding="utf-8")
    print(f"  {name}: {len(feats)} features")


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    try:
        run_query(QUERIES["lamps"])
    except Exception as ex:  # noqa: BLE001
        print(f"Overpass unavailable ({ex}); using the OSM editing API in tiles instead.")
        for name, feats in fetch_via_osm_api().items():
            write(name, feats, "OSM API 0.6")
        return 0
    for name, body in QUERIES.items():
        print(f"fetching {name} …", flush=True)
        data = run_query(body)
        feats = to_features(data)
        fc = {"type": "FeatureCollection",
              "properties": {"source": "OpenStreetMap contributors, ODbL", "bbox": BBOX,
                             "fetched": time.strftime("%Y-%m-%d")},
              "features": feats}
        (OUT / f"{name}.geojson").write_text(json.dumps(fc, separators=(",", ":")), encoding="utf-8")
        print(f"  {len(feats)} features")
        time.sleep(2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
