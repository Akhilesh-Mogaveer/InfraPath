"""InfraPath engine state: static geography + mutable records -> ranked, explained queue."""
from __future__ import annotations

import json
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
from shapely.geometry import Point, shape
from shapely.strtree import STRtree

from .database.connection import DatabaseManager
from .engine import delay as delay_mod
from .engine import monsoon
from .engine.constants import (
    APPROVERS, CATEGORIES, DESIGN_LIFE, QUEUE_CONDITION_THRESHOLD, RISK_LABELS, TYPE_CATEGORY, TYPE_LABEL, risk_class,
)
from .services.member1_sync import Member1Bridge
from .utils.image_processing import analyze_image_quality
from .utils.validators import (
    CATEGORY_TO_INFRA_TYPE, CORE_CATEGORY_MAP, normalize_infrastructure_type, normalize_issue_category,
    parse_timestamp, sanitize_identifier, sanitize_text, validate_coordinates, validate_gps_accuracy,
)
from .engine.equity import equity as equity_calc
from .engine.geo import geom_to_m, m_to_geojson, to_ll, to_m
from .engine.optimizer import Job, fcfs, solve
from .engine.scoring import (
    CASCADE_BONUS, CASCADE_POF, CASCADE_RADIUS_M, DEFAULT_WEIGHTS, Score, pof, reason, score,
)
from .engine.severity import dhash, load_model
from .engine.snapping import AssetIndex, find_case
from .engine.trust import case_evidence, is_duplicate, trust_score
from .repository import (
    ROOT, Repository, cases as cases_t, now, packages as packages_t,
    provisional as provisional_t, reports as reports_t,
)

SEED = ROOT / "data" / "seed"
CACHE = ROOT / "data" / "cache"
UPLOADS = ROOT / "data" / "uploads"
OPEN_CASE_DAYS = 60
# F5/F7: an override that lifts a job into the top of the queue makes it must-include in the package.
MUST_INCLUDE_TOP = 20
ACTOR_ROLES = ("engineer", "commissioner")
SEED_OVERRIDE = {"asset_id": "R-1890", "to_rank": 1, "reason": "Moved up for the Dasara procession route on Saturday",
                 "approver": "Commissioner", "actor_role": "commissioner"}
DEMO_MODE = os.environ.get("INFRAPATH_DEMO", "1") not in ("0", "false", "no")
WEATHER_URL = ("https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
               "&daily=precipitation_sum&timezone=Asia%2FKolkata&forecast_days={days}")
IST = timezone(timedelta(hours=5, minutes=30))


@dataclass
class Snapshot:
    version: int
    weights: dict
    weights_version: int
    rain: dict
    scores: dict[str, Score]
    queue: list[dict]
    rank_of: dict[str, int]
    zones: dict[str, dict]
    trust: dict[str, dict]
    case_info: dict[str, dict]
    asset_cases: dict[str, list[str]]
    overrides_by_asset: dict[str, dict]
    computed_ms: float
    reasons: dict[str, str] = field(default_factory=dict)
    d_why: dict[str, str] = field(default_factory=dict)
    escalated: set = field(default_factory=set)
    dry_rank: dict[str, int] = field(default_factory=dict)


class Engine:
    def __init__(self, repo: Repository | None = None):
        self.repo = repo or Repository()
        self.lock = threading.RLock()
        self.model = load_model()
        self.m1_db = DatabaseManager(self.repo.url)
        self.m1_db.create_tables()
        self.m1 = Member1Bridge(self, self.m1_db)
        self._weather_cache: tuple[float, dict] | None = None
        self._forecast: dict[str, dict] = {}
        self._wlock = threading.Lock()
        self._refreshing = False
        self._version = 0
        self.snapshot: Snapshot | None = None
        self._load_static()
        if not self.repo.policy_versions():
            self.reset()
        else:
            self._load_provisional()
            self.recompute()
            from sqlalchemy import func, select
            from .models.ward import Ward

            with self.m1_db.session_scope() as session:
                if (session.scalar(select(func.count()).select_from(Ward)) or 0) == 0:
                    self.m1.sync_all()

    # ------------------------------------------------------------ static data
    def _load_static(self) -> None:
        fc = json.loads((SEED / "assets.geojson").read_text(encoding="utf-8"))
        self.static_assets: dict[str, dict] = {}
        for f in fc["features"]:
            a = dict(f["properties"])
            a["_geom"] = geom_to_m(shape(f["geometry"]))
            a["_geojson"] = f["geometry"]
            a["provisional"] = False
            self.static_assets[a["id"]] = a
        self.zones_fc = json.loads((SEED / "zones.geojson").read_text(encoding="utf-8"))
        self.borders_fc = _internal_borders(self.zones_fc)
        self.zones = {f["properties"]["id"]: {**f["properties"], "_geom": geom_to_m(shape(f["geometry"]))}
                      for f in self.zones_fc["features"]}
        self.zone_tree = STRtree([z["_geom"] for z in self.zones.values()])
        self.zone_ids = list(self.zones)
        self.pois_fc = json.loads((SEED / "pois.geojson").read_text(encoding="utf-8"))
        self.flood_fc = json.loads((SEED / "flood.geojson").read_text(encoding="utf-8"))
        self.seed_reports = json.loads((SEED / "reports.json").read_text(encoding="utf-8"))
        self.meta = json.loads((SEED / "meta.json").read_text(encoding="utf-8"))
        poi_items = [(f["properties"], geom_to_m(shape(f["geometry"]))) for f in self.pois_fc["features"]]
        self.poi_by_kind = {}
        for kind in ("hospital", "school", "market"):
            items = [(p, g) for p, g in poi_items if p["kind"] == kind]
            self.poi_by_kind[kind] = (STRtree([g for _, g in items]) if items else None, items)
        self.flood_geoms = [(f["properties"]["name"], geom_to_m(shape(f["geometry"]))) for f in self.flood_fc["features"]]
        self.assets = dict(self.static_assets)
        self.index = AssetIndex(list(self.assets.values()))
        self.zone_points = {}
        for z, zz in self.zones.items():
            c = zz["_geom"].centroid
            lon, lat = to_ll(c.x, c.y)
            self.zone_points[z] = (round(lat, 4), round(lon, 4))
        # F3 cascade: drains within 30 m of each road segment (static geometry, computed once).
        roads = [a for a in self.static_assets.values() if a["type"] == "road"]
        road_tree = STRtree([a["_geom"] for a in roads])
        self.road_drains: dict[str, list[str]] = defaultdict(list)
        for d in self.static_assets.values():
            if d["type"] != "drain":
                continue
            for i in road_tree.query(d["_geom"], predicate="dwithin", distance=CASCADE_RADIUS_M):
                self.road_drains[roads[i]["id"]].append(d["id"])

    def zone_of(self, g) -> str | None:
        p = g if isinstance(g, Point) else g.representative_point()
        for i in self.zone_tree.query(p):
            z = self.zone_ids[i]
            if self.zones[z]["_geom"].contains(p):
                return z
        # nearest zone within 300 m
        i = self.zone_tree.nearest(p)
        z = self.zone_ids[i]
        return z if self.zones[z]["_geom"].distance(p) < 300 else None

    def _load_provisional(self) -> None:
        self.assets = dict(self.static_assets)
        for row in self.repo.provisional_assets():
            a = self._provisional_asset(row)
            self.assets[a["id"]] = a
        self.index = AssetIndex(list(self.assets.values()))

    def _provisional_asset(self, row: dict) -> dict:
        x, y = to_m(row["lon"], row["lat"])
        g = Point(x, y)
        a = {**row["props"], "id": row["id"], "type": row["type"], "zone": row["zone"], "provisional": True,
             "_geom": g, "_geojson": {"type": "Point", "coordinates": [row["lon"], row["lat"]]}}
        return a

    def _exposure(self, g) -> dict:
        out = {}
        for kind, (tree, items) in self.poi_by_kind.items():
            if tree is None:
                out[f"near_{kind}_m"] = None
                out[f"near_{kind}_name"] = None
                continue
            i = tree.nearest(g)
            out[f"near_{kind}_m"] = round(items[i][1].distance(g))
            out[f"near_{kind}_name"] = items[i][0]["name"]
        fl = next((n for n, fg in self.flood_geoms if fg.intersects(g)), None)
        out["flood_zone"] = fl is not None
        out["flood_name"] = fl
        return out

    # ------------------------------------------------------------ demo reset
    def reset(self) -> float:
        t0 = time.perf_counter()
        with self.lock:
            self.repo.wipe()
            ts = now()
            self.repo.add_policy_version(weights=dict(DEFAULT_WEIGHTS), updated_by="System default",
                                         note="Initial policy", created_at=ts)
            # Demo mode opens on the monsoon scenario so the rain banner and escalated drains
            # show on first load; turn it off from the demo panel to see the dry-weather queue.
            self.repo.set("rain_simulated", DEMO_MODE)
            rows, case_rows = [], []
            open_cases: list[dict] = []
            for i, r in enumerate(sorted(self.seed_reports, key=lambda r: -r["age_hours"])):
                created = ts - timedelta(hours=r["age_hours"])
                age_h = r["age_hours"]
                for c in open_cases:
                    c["last_age_h"] = (ts - c["_last"]).total_seconds() / 3600
                c = find_case(open_cases, r["asset_id"], r["category"], 0)
                if c is None:
                    cid = f"C-{len(case_rows) + 1:04d}"
                    c = {"id": cid, "asset_id": r["asset_id"], "category": r["category"], "status": "open",
                         "created_at": created, "_last": created, "last_age_h": age_h}
                    open_cases.append(c)
                    case_rows.append(c)
                c["_last"] = created
                rows.append({
                    "id": f"RP-{i + 1:05d}", "case_id": c["id"], "asset_id": r["asset_id"], "category": r["category"],
                    "lon": r["lon"], "lat": r["lat"], "gps_accuracy_m": r["gps_accuracy_m"], "photo": r["photo"],
                    "photo_path": None, "phash": r["phash"], "severity": r["severity"],
                    "severity_conf": r["severity_conf"], "model": "seeded", "reporter": r["reporter"],
                    "reporter_valid_reports": r["reporter_valid_reports"], "reporter_flagged": r["reporter_flagged"],
                    "note": r["note"], "seeded": True, "snap_distance_m": None, "snap_rule": "seeded",
                    "created_at": created,
                })
            self.repo.bulk(cases_t, [{k: v for k, v in c.items() if not k.startswith("_") and k != "last_age_h"} for c in case_rows])
            self.repo.bulk(reports_t, rows)
            # Keep the cached forecast: a reset changes our data, not the weather, and a live
            # fetch here would make the reset depend on the venue's network.
            self._load_provisional()
            self.recompute()
            self._seed_override(ts)
            self.m1.sync_all()
        return round(time.perf_counter() - t0, 3)

    def _seed_override(self, ts) -> None:
        """Exactly one ledger entry after every reset, so the ledger and the queue tag are never
        empty on stage: R-1890 at Kottara Chowki moved to rank 1 for the Dasara procession."""
        o = SEED_OVERRIDE
        if o["asset_id"] not in self.snapshot.rank_of:
            return
        self._append_override(o["asset_id"], o["to_rank"], o["reason"], o["approver"], o["actor_role"],
                              created_at=ts - timedelta(hours=26), check_rank=False)

    # ------------------------------------------------------------ F7 override ledger
    def _append_override(self, asset_id: str, to_rank: int, reason: str, approver: str, actor_role: str,
                         package_id: str | None = None, created_at=None, check_rank: bool = True) -> dict:
        snap = self.snapshot
        if asset_id not in snap.rank_of:
            raise ValueError("Only assets in the queue can be moved.")
        fr = snap.rank_of[asset_id]
        if check_rank and not 1 <= int(to_rank) <= len(snap.queue):
            raise ValueError(f"New rank must be between 1 and {len(snap.queue)}.")
        to = max(1, min(int(to_rank), len(snap.queue)))
        if check_rank and to == fr:
            raise ValueError("The asset is already at that rank.")
        sc = snap.scores[asset_id]
        row = self.repo.append_ledger({
            "kind": "override", "asset_id": asset_id, "original_rank": fr, "new_rank": to,
            "original_priority": sc.priority, "original_index_100": sc.index, "policy_version": snap.weights_version,
            "reason": reason.strip(), "approver": approver, "actor_role": actor_role, "package_id": package_id,
            "created_at": created_at or now(),
        })
        self.recompute()
        return row

    def record_override(self, **kw) -> dict:
        with self.lock:
            return self._append_override(**kw)

    def revert_override(self, override_id: str, reason: str, approver: str, actor_role: str) -> dict:
        """Reverting writes a new entry; the original stays in the ledger untouched."""
        with self.lock:
            target = next((r for r in self.repo.ledger() if r["override_id"] == override_id), None)
            if target is None or target["kind"] != "override":
                raise LookupError(f"No override {override_id}")
            active = self.snapshot.overrides_by_asset.get(target["asset_id"])
            if not active or active["override_id"] != override_id:
                raise ValueError(f"{override_id} is not the active override for {target['asset_id']}.")
            snap = self.snapshot
            aid = target["asset_id"]
            sc = snap.scores[aid]
            row = self.repo.append_ledger({
                "kind": "revert", "reverts": override_id, "asset_id": aid,
                "original_rank": snap.rank_of.get(aid, target["new_rank"]),
                "new_rank": next((q["base_rank"] for q in snap.queue if q["asset_id"] == aid), target["original_rank"]),
                "original_priority": sc.priority, "original_index_100": sc.index, "policy_version": snap.weights_version,
                "reason": f"Reverted {override_id}: {reason.strip()}", "approver": approver, "actor_role": actor_role,
                "created_at": now(),
            })
            self.recompute()
            return row

    def preview_ranks(self, weights: dict) -> dict:
        """How the queue would move under these weights, without saving them."""
        cur = self.snapshot
        snap = self.recompute(weights_preview=weights)
        moved = [(aid, cur.rank_of[aid], snap.rank_of.get(aid)) for aid in cur.rank_of
                 if snap.rank_of.get(aid) != cur.rank_of[aid]]
        top_now = {q["asset_id"] for q in cur.queue[:20]}
        top_new = {q["asset_id"] for q in snap.queue[:20]}
        moved.sort(key=lambda m: min(m[1], m[2] or 10**6))
        qn = {q["asset_id"]: q for q in snap.queue}
        return {
            "changed": len(moved), "queue_size": len(snap.queue),
            "top20_changed": sum(1 for m in moved if m[1] <= 20 or (m[2] or 10**6) <= 20),
            "entering_top20": sorted(top_new - top_now), "leaving_top20": sorted(top_now - top_new),
            "moves": [{"asset_id": a, "name": qn[a]["name"] if a in qn else a, "from": f, "to": t}
                      for a, f, t in moved[:6]],
        }

    # ------------------------------------------------------------ weather (F6)
    def forecast(self) -> dict[str, dict]:
        """3-day daily rainfall per zone: {zone: {"days": [...], "source": ...}}.

        One Open-Meteo call per zone centroid, cached for 30 minutes. A stale entry is served
        while a background refresh runs, so a slow venue network never blocks a recompute.
        A failed fetch keeps the last cached value; with no cache the zone reads 0 mm."""
        if self.repo.get("rain_simulated", False):
            today = datetime.now(IST).date()
            days = [{"date": (today + timedelta(days=i)).isoformat(), "day": (today + timedelta(days=i)).strftime("%A"),
                     "mm": mm} for i, mm in enumerate(monsoon.SIMULATED_MM)]
            return {z: {"days": days, "source": "simulated"} for z in self.zones}
        with self._wlock:
            if not self._forecast:
                self._forecast = self._read_forecast_cache()
            missing = [z for z in self.zones if z not in self._forecast]
        if missing:
            self._fetch_zones(missing)
        with self._wlock:
            stale = [z for z in self.zones if time.time() - self._forecast[z]["_t"] >= monsoon.CACHE_SECONDS]
            if stale and not self._refreshing:
                self._refreshing = True
                threading.Thread(target=self._refresh_forecast, args=(stale,), daemon=True).start()
            return {z: {k: v for k, v in self._forecast[z].items() if not k.startswith("_")} for z in self.zones}

    def _read_forecast_cache(self) -> dict[str, dict]:
        f = CACHE / "weather_zones.json"
        if not f.exists():
            return {}
        try:
            raw = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return {z: {"days": v["days"], "source": "live", "_t": v["fetched"],
                    "fetched_at": datetime.fromtimestamp(v["fetched"], timezone.utc).isoformat()}
                for z, v in raw.items() if z in self.zones}

    def _fetch_one(self, z: str) -> list[dict] | None:
        lat, lon = self.zone_points[z]
        try:
            r = httpx.get(WEATHER_URL.format(lat=lat, lon=lon, days=monsoon.FORECAST_DAYS), timeout=4)
            r.raise_for_status()
            d = r.json()["daily"]
            return [{"date": t, "day": datetime.fromisoformat(t).strftime("%A"), "mm": float(mm or 0)}
                    for t, mm in zip(d["time"], d["precipitation_sum"])]
        except Exception:  # noqa: BLE001 - any failure falls back to the cache
            return None

    def _fetch_zones(self, zs: list[str]) -> None:
        with ThreadPoolExecutor(max_workers=len(zs) or 1) as ex:
            results = dict(zip(zs, ex.map(self._fetch_one, zs)))
        t = time.time()
        with self._wlock:
            for z, days in results.items():
                if days is not None:
                    self._forecast[z] = {"days": days, "source": "live", "_t": t,
                                         "fetched_at": datetime.fromtimestamp(t, timezone.utc).isoformat()}
                elif z in self._forecast and self._forecast[z]["source"] != "unavailable":
                    # keep the last good forecast; try again in two minutes
                    self._forecast[z] = {**self._forecast[z], "source": "cached", "_t": t - monsoon.CACHE_SECONDS + 120}
                else:
                    self._forecast[z] = {"days": [], "source": "unavailable", "fetched_at": None,
                                         "_t": t - monsoon.CACHE_SECONDS + 120}
            good = {z: {"fetched": v["_t"], "days": v["days"]} for z, v in self._forecast.items() if v["source"] == "live"}
            if good:
                try:
                    CACHE.mkdir(parents=True, exist_ok=True)
                    f = CACHE / "weather_zones.json"
                    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
                    f.write_text(json.dumps({**old, **good}), encoding="utf-8")
                except (OSError, ValueError):
                    pass

    def _refresh_forecast(self, zs: list[str]) -> None:
        try:
            before = {z: (v["source"], tuple(d["mm"] for d in v["days"])) for z, v in self._forecast.items()}
            self._fetch_zones(zs)
            after = {z: (v["source"], tuple(d["mm"] for d in v["days"])) for z, v in self._forecast.items()}
            if before != after:
                with self.lock:
                    self.recompute()
        finally:
            self._refreshing = False

    def weather(self) -> dict:
        _, w = self.policy()
        return monsoon.summarize(self.forecast(), {z: zz["name"] for z, zz in self.zones.items()},
                                 float(w.get("rain_threshold_mm", monsoon.DEFAULT_THRESHOLD_MM)))

    # ------------------------------------------------------------ policy
    def policy(self) -> tuple[int, dict]:
        vs = self.repo.policy_versions()
        v = vs[-1]
        return v["version"], {**DEFAULT_WEIGHTS, **v["weights"]}

    # ------------------------------------------------------------ recompute
    def recompute(self, weights_preview: dict | None = None) -> Snapshot:
        """Re-score the city. With weights_preview, score under those weights and return the
        snapshot without making it current (used for the policy "jobs change rank" preview)."""
        with self.lock:
            t0 = time.perf_counter()
            ts = now()
            wv, weights = self.policy()
            if weights_preview is not None:
                weights = {**weights, **weights_preview}
            threshold = float(weights.get("rain_threshold_mm", monsoon.DEFAULT_THRESHOLD_MM))
            rain = monsoon.summarize(self.forecast(), {z: zz["name"] for z, zz in self.zones.items()}, threshold)
            zrain = rain["zones"]
            reps = self.repo.reports()
            cs = {c["id"]: c for c in self.repo.cases()}

            # --- trust per report (needs case context for bursts and photo duplicates)
            trust: dict[str, dict] = {}
            seen_hashes: list[int] = []
            by_case: dict[str, list[dict]] = defaultdict(list)
            for r in reps:
                by_case[r["case_id"]].append(r)
            for r in reps:  # chronological
                dup = is_duplicate(r["phash"], seen_hashes)
                if r["phash"]:
                    seen_hashes.append(int(r["phash"], 16))
                t = r["created_at"]
                burst = sum(1 for o in by_case[r["case_id"]] if o["id"] != r["id"]
                            and abs((o["created_at"] - t).total_seconds()) <= 600)
                res = trust_score(accuracy_m=r["gps_accuracy_m"], has_photo=bool(r["photo"]), duplicate=dup,
                                  severity=r["severity"], confidence=r["severity_conf"],
                                  valid_reports=r["reporter_valid_reports"] or 0,
                                  flagged=bool(r["reporter_flagged"]), others_in_burst=burst,
                                  future=t > ts + timedelta(minutes=5))
                trust[r["id"]] = {"components": res.components, "trust": res.trust, "duplicate": dup}

            # --- case evidence
            case_info: dict[str, dict] = {}
            asset_cases: dict[str, list[str]] = defaultdict(list)
            for cid, rs in by_case.items():
                c = cs.get(cid)
                if not c:
                    continue
                trusts = [trust[r["id"]]["trust"] for r in rs]
                last = max(r["created_at"] for r in rs)
                first = min(r["created_at"] for r in rs)
                is_open = c["status"] == "open" and (ts - last).days <= OPEN_CASE_DAYS
                case_info[cid] = {
                    "id": cid, "asset_id": c["asset_id"], "category": c["category"], "status": c["status"],
                    "open": is_open, "n": len(rs), "n_strong": sum(1 for t in trusts if t >= 0.5),
                    "sum_trust": round(sum(trusts), 3), "E": case_evidence(trusts),
                    "first_at": first, "last_at": last,
                }
                asset_cases[c["asset_id"]].append(cid)

            def asset_E(aid: str) -> tuple[float, int, int, float]:
                ids = [cid for cid in asset_cases.get(aid, []) if case_info[cid]["open"]]
                if not ids:
                    return 0.0, 0, 0, 0.0
                st = sum(case_info[c]["sum_trust"] for c in ids)
                return case_evidence([st]), sum(case_info[c]["n"] for c in ids), \
                    sum(case_info[c]["n_strong"] for c in ids), st

            # --- damage severity (F1/F2 output): mean photo severity of trusted reports on open cases
            sev_sum, sev_n = defaultdict(float), defaultdict(int)
            for r in reps:
                ci = case_info.get(r["case_id"])
                if ci and ci["open"] and trust[r["id"]]["trust"] >= 0.5 and r["severity"] is not None:
                    sev_sum[r["asset_id"]] += r["severity"]
                    sev_n[r["asset_id"]] += 1
            sev = {aid: round(sev_sum[aid] / sev_n[aid], 2) for aid in sev_n}

            # --- drain-to-road cascade: a drain at PoF >= 4 adds 0.5 to the PoF of roads within 30 m
            drain_pof = {aid: pof(a, severity=sev.get(aid))[0] for aid, a in self.assets.items() if a["type"] == "drain"}
            cascade: dict[str, tuple[float, str]] = {}
            for rid, dids in self.road_drains.items():
                # compared at the two decimals the panel shows, so "PoF 4.00" always cascades
                hot = [(drain_pof[d], d) for d in dids if round(drain_pof.get(d, 0), 2) >= CASCADE_POF]
                if hot and rid in self.assets:
                    cascade[rid] = (CASCADE_BONUS, max(hot)[1])

            # --- D per asset from its own zone's forecast
            Dv: dict[str, float] = {}
            d_why: dict[str, str] = {}
            for aid, a in self.assets.items():
                Dv[aid], d_why[aid] = monsoon.delay_risk(a, zrain[a["zone"]]["max_mm"], threshold)

            # --- base scores (Q = 0)
            Ecache = {aid: asset_E(aid) for aid in self.assets}
            base: dict[str, Score] = {}
            for aid, a in self.assets.items():
                base[aid] = score(a, weights, Ecache[aid][0], Dv[aid], 0.0, severity=sev.get(aid), cascade=cascade.get(aid))
            zone_sum, zone_n, zone_reports = defaultdict(float), defaultdict(int), defaultdict(int)
            # Zone risk is structural (PoF x CoF): it must not move with the weather or with
            # complaint volume, or the complaint gap it is compared against would be circular.
            for aid, a in self.assets.items():
                zone_sum[a["zone"]] += base[aid].pof * base[aid].cof
                zone_n[a["zone"]] += 1
            for r in reps:
                if (ts - r["created_at"]).days <= OPEN_CASE_DAYS and r["asset_id"] in self.assets:
                    zone_reports[self.assets[r["asset_id"]]["zone"]] += 1
            zrisk = {z: zone_sum[z] / max(1, zone_n[z]) for z in self.zones}
            zcomp = {z: zone_reports[z] / max(1, zone_n[z]) for z in self.zones}
            eq = equity_calc(zrisk, zcomp)
            zones = {}
            for z, zz in self.zones.items():
                zones[z] = {"id": z, "name": zz["name"], "assets": zone_n[z], "reports": zone_reports[z],
                            "area_km2": zz["area_km2"], "mean_priority": round(zrisk[z], 3),
                            "reports_per_100_assets": round(100 * zcomp[z], 2), **eq[z]}

            # --- final scores
            scores: dict[str, Score] = {}
            for aid, a in self.assets.items():
                # Q is continuous: every zone gets max(0, risk pct - complaint pct); "silent"
                # (Q > 0.25) is only a label. The multiplier is capped in score().
                Q = zones[a["zone"]]["Q"]
                scores[aid] = (score(a, weights, Ecache[aid][0], Dv[aid], Q, severity=sev.get(aid), cascade=cascade.get(aid))
                               if Q else base[aid])

            # --- queue membership + ordering + overrides
            members = [aid for aid, a in self.assets.items()
                       if a["condition"] < QUEUE_CONDITION_THRESHOLD or Ecache[aid][1] > 0]
            members.sort(key=lambda aid: (-scores[aid].priority, aid))
            base_rank = {aid: i + 1 for i, aid in enumerate(members)}
            # Overrides change the final order only; scores above are never touched.
            latest: dict[str, dict] = {}
            for o in self.repo.ledger():
                if o["kind"] == "override":
                    latest[o["asset_id"]] = o
                elif latest.get(o["asset_id"], {}).get("override_id") == o["reverts"]:
                    del latest[o["asset_id"]]
            order = list(members)
            for o in sorted(latest.values(), key=lambda o: o["seq"]):
                if o["asset_id"] in order:
                    order.remove(o["asset_id"])
                    order.insert(max(0, min(len(order), o["new_rank"] - 1)), o["asset_id"])
            rank_of = {aid: i + 1 for i, aid in enumerate(order)}

            # --- F6 escalation: queued drains and low-lying roads in a zone whose forecast crosses the
            # threshold. dry_rank is where each job would stand with no rain term (D = 0).
            wd = weights["flood"]
            dry = {aid: scores[aid].priority / (1 + wd * scores[aid].D) for aid in members}
            dry_rank = {aid: i + 1 for i, aid in enumerate(sorted(members, key=lambda x: (-dry[x], x)))}
            escalated = {aid for aid in members
                         if zrain[self.assets[aid]["zone"]]["active"] and monsoon.is_escalation_candidate(self.assets[aid])}

            queue = []
            reasons = {}
            for aid in order:
                a = self.assets[aid]
                s = scores[aid]
                E, n, n_strong, eff = Ecache[aid]
                zr = zrain[a["zone"]]
                rs = reason(a, s, zr, self.zones[a["zone"]]["name"], n, n_strong, eff)
                rs_core = reason(a, s, zr, self.zones[a["zone"]]["name"], n, n_strong, eff, with_equity=False)
                reasons[aid] = rs
                open_ids = [c for c in asset_cases.get(aid, []) if case_info[c]["open"]]
                first_ages = [(ts - case_info[c]["first_at"]).total_seconds() / 3600 for c in open_ids]
                queue.append({
                    "rank": rank_of[aid], "base_rank": base_rank[aid], "asset_id": aid,
                    "computed_rank": base_rank[aid], "final_rank": rank_of[aid], "policy_version": wv,
                    "name": self.asset_name(a), "type": a["type"], "zone": a["zone"],
                    "zone_name": self.zones[a["zone"]]["name"], "priority": s.priority, "index": s.index,
                    "escalated": aid in escalated, "dry_rank": dry_rank[aid], "cascade_from": s.cascade_from,
                    "risk_class": s.risk_class, "pof": s.pof, "cof": s.cof, "E": s.E, "D": s.D, "Q": s.Q,
                    "contributions": s.contributions, "reason": rs, "reason_core": rs_core,
                    "silent_ward": bool(zones[a["zone"]]["silent"]), "cost_inr": a["cost_inr"],
                    "crew_days": a["crew_days"], "risk_reduction": a["risk_reduction"], "job": a["job"],
                    "condition": a["condition"], "report_count": n,
                    "case_id": max(open_ids, key=lambda c: case_info[c]["n"]) if open_ids else None,
                    "first_report_age_h": max(first_ages) if first_ages else None,
                    "provisional": a.get("provisional", False),
                    "override": _ov(latest.get(aid)),
                    "lonlat": list(to_ll(*_centroid(a["_geom"]))),
                })
            snap = Snapshot(
                version=self._version + 1, weights=weights, weights_version=wv, rain=rain, scores=scores, queue=queue,
                rank_of=rank_of, zones=zones, trust=trust, case_info=case_info, asset_cases=dict(asset_cases),
                overrides_by_asset=latest, computed_ms=round((time.perf_counter() - t0) * 1000, 1), reasons=reasons,
                d_why=d_why, escalated=escalated, dry_rank=dry_rank,
            )
            if weights_preview is not None:
                return snap
            self._version += 1
            snap.version = self._version
            self.snapshot = snap
            self._reports = reps
            return self.snapshot

    # ------------------------------------------------------------ helpers
    def asset_name(self, a: dict) -> str:
        label = TYPE_LABEL[a["type"]]
        street = a.get("street") or ""
        zone = self.zones[a["zone"]]["name"] if a.get("zone") in self.zones else ""
        place = a.get("flood_name") if a.get("flood_name") and a["type"] in ("drain", "road") else None
        where = place or (f"{street}, {zone}" if street else zone)
        return f"{label} {a['id']}, {where}"

    def reports_for(self, aid: str) -> list[dict]:
        return [r for r in self._reports if r["asset_id"] == aid]

    def zone_rain(self, aid: str) -> dict:
        return self.snapshot.rain["zones"][self.assets[aid]["zone"]]

    def simulate(self, aid: str, max_days: int = 60) -> dict:
        """F6 cost of delay: projected Priority index for 0-60 days of waiting (engine/delay.py)."""
        snap = self.snapshot
        a = self.assets[aid]
        s0 = snap.scores[aid]
        active = bool(self.zone_rain(aid)["active"])
        series = delay_mod.project(a, s0.index, s0.D, active, max_days)
        for p in series:
            p["index"] = int(round(p["index"]))
            p["risk_class"] = risk_class(p["index"])
        return {"series": series, "assumption": delay_mod.assumption(a, s0.D, active), "rain_active": active}

    # ------------------------------------------------------------ citizen report
    def submit_report(self, *, lon: float, lat: float, category: str, accuracy_m: float | None,
                      photo: bytes | None, note: str, reporter: str,
                      infrastructure_type: str | None = None,
                      report_id: str | None = None,
                      submitted_at: datetime | str | None = None) -> dict:
        lat, lon = validate_coordinates(lat, lon)
        accuracy_m = validate_gps_accuracy(accuracy_m)
        normalized_cat = normalize_issue_category(category)
        norm_infra = normalize_infrastructure_type(infrastructure_type) if infrastructure_type else None
        if norm_infra and normalized_cat != "other_damage" and norm_infra != CATEGORY_TO_INFRA_TYPE.get(normalized_cat):
            raise ValueError(f"Infrastructure type {norm_infra!r} conflicts with issue category {normalized_cat!r}")
        if normalized_cat == "other_damage" and norm_infra and norm_infra in TYPE_CATEGORY:
            core_cat = TYPE_CATEGORY[norm_infra]
        else:
            core_cat = CORE_CATEGORY_MAP.get(normalized_cat, normalized_cat)
        if core_cat not in CATEGORIES:
            raise ValueError("unknown category")
        if photo is not None:
            if len(photo) == 0:
                raise ValueError("Uploaded photograph is empty")
            img_q = analyze_image_quality(photo)
            if not img_q.valid:
                raise ValueError(img_q.error or "Invalid or corrupted image upload")
        note = sanitize_text(note, max_len=500)
        reporter = sanitize_identifier(reporter, default="anon", max_len=64)
        ts = parse_timestamp(submitted_at) if submitted_at is not None else now()
        category = core_cat
        with self.lock:
            x, y = to_m(lon, lat)
            snap = self.index.snap(x, y, category)
            atype = CATEGORIES[category]["type"]
            provisional = False
            if snap.asset_id is None:
                zone = self.zone_of(Point(x, y))
                if zone is None:
                    raise ValueError("This location is outside the demo zones.")
                pid = self.repo.next_id(provisional_t, "P-", 3)
                sev, _ = self.model.predict(photo, category)
                props = {
                    "condition": int(max(5, 100 - sev * 18)), "install_year": 2026 - DESIGN_LIFE[atype] // 2,
                    "design_life_years": DESIGN_LIFE[atype], "last_inspection_days": 730, "past_failures": 0,
                    "usage": 0.4, "population_served": 2000, "street": "", "job": "Site inspection and repair",
                    "cost_inr": 60000 if atype == "streetlight" else 150000, "crew_days": 1.0,
                    "risk_reduction": 0.8, **self._exposure(Point(x, y)),
                }
                self.repo.add(provisional_t, {"id": pid, "type": atype, "lon": lon, "lat": lat, "zone": zone,
                                              "props": props, "created_at": ts})
                self._load_provisional()
                asset_id = pid
                provisional = True
            else:
                asset_id = snap.asset_id

            # cluster into a case
            cs = self.repo.cases()
            reps = self.repo.reports()
            last_by_case: dict[str, datetime] = {}
            for r in reps:
                last_by_case[r["case_id"]] = max(last_by_case.get(r["case_id"], r["created_at"]), r["created_at"])
            cands = [{**c, "last_age_h": (ts - last_by_case.get(c["id"], c["created_at"])).total_seconds() / 3600}
                     for c in cs]
            case = find_case(cands, asset_id, category, 0)
            if case is not None and normalized_cat != category:
                from .database.repositories import Member1Repository
                with self.m1_db.session_scope() as session:
                    m1_case = Member1Repository(session).find_open_case(
                        asset_id=asset_id,
                        issue_category=normalized_cat,
                        since=ts - timedelta(days=30),
                    )
                    case = {"id": m1_case.id} if m1_case is not None else None
            joined = case is not None
            if case is None:
                cid = f"C-{len(cs) + 1:04d}"
                self.repo.add(cases_t, {"id": cid, "asset_id": asset_id, "category": category, "status": "open",
                                        "created_at": ts})
            else:
                cid = case["id"]

            sev, conf = self.model.predict(photo, category)
            ph = dhash(photo) if photo else None
            if report_id:
                rid = sanitize_identifier(report_id, default="")
                if not rid:
                    raise ValueError("Invalid report_id")
                if any(r["id"] == rid for r in reps):
                    raise ValueError(f"Report ID {rid!r} already exists")
            else:
                rid = f"RP-{len(reps) + 1:05d}"
            photo_path = None
            if photo:
                UPLOADS.mkdir(parents=True, exist_ok=True)
                photo_path = f"{rid}.jpg"
                (UPLOADS / photo_path).write_bytes(photo)
            snap_info = self.snapshot.trust if self.snapshot else {}
            valid = sum(1 for r in reps if r["reporter"] == reporter and snap_info.get(r["id"], {}).get("trust", 0) >= 0.5)
            self.repo.add(reports_t, {
                "id": rid, "case_id": cid, "asset_id": asset_id, "category": category, "lon": lon, "lat": lat,
                "gps_accuracy_m": accuracy_m, "photo": bool(photo), "photo_path": photo_path, "phash": ph,
                "severity": sev, "severity_conf": conf, "model": self.model.name, "reporter": reporter,
                "reporter_valid_reports": valid, "reporter_flagged": False, "note": note[:500], "seeded": False,
                "snap_distance_m": snap.distance_m, "snap_rule": snap.rule if not provisional else "provisional asset",
                "created_at": ts,
            })
            s = self.recompute()
            m1_extra = self.m1.record_submitted_report(
                report_id=rid, case_id=cid, asset_id=asset_id, category=normalized_cat,
                lon=lon, lat=lat, accuracy_m=accuracy_m, photo_bytes=photo, photo_path=photo_path,
                phash=ph, note=note, reporter=reporter, created_at=ts, provisional=provisional,
                snap_distance_m=snap.distance_m,
            )
            ci = s.case_info[cid]
            q = next((x for x in s.queue if x["asset_id"] == asset_id), None)
            a = self.assets[asset_id]
            return {
                "report_id": rid, "case_id": cid, "joined": joined, "asset_id": asset_id,
                "asset_name": self.asset_name(a), "asset_type": a["type"], "provisional": provisional,
                "snap": {"distance_m": snap.distance_m, "rule": snap.rule if not provisional else "provisional asset",
                         "radius_m": snap.radius_m},
                "report_count": ci["n"], "rank": q["rank"] if q else None, "queue_size": len(s.queue),
                "reason": q["reason"] if q else s.reasons.get(asset_id),
                "trust": s.trust[rid], "evidence": ci["E"], "severity": {"value": sev, "confidence": conf, "model": self.model.name},
                "priority": s.scores[asset_id].priority, "index": s.scores[asset_id].index,
                "risk_class": s.scores[asset_id].risk_class,
                "contributions": s.scores[asset_id].contributions, "zone_name": self.zones[a["zone"]]["name"],
                **m1_extra,
            }

    # ------------------------------------------------------------ optimizer
    def optimize(self, budget_lakh: float, crews: int, days: int, zone_cap_pct: float = 40.0,
                 actor_role: str = "commissioner") -> dict:
        snap = self.snapshot
        budget = int(round(budget_lakh * 100000))
        crew_cap = float(crews * days)
        # Must-include: jobs an override lifted into the top ranks, taken in final-rank order while
        # they fit the budget and crew time. The rest are left to the optimizer.
        must: dict[str, str] = {}
        spent, crew = 0, 0.0
        for q in snap.queue:
            o = q["override"]
            if o and o["to_rank"] < o["from_rank"] and q["rank"] <= MUST_INCLUDE_TOP:
                if spent + q["cost_inr"] <= budget and crew + q["crew_days"] <= crew_cap:
                    must[q["asset_id"]] = o["id"]
                    spent += q["cost_inr"]
                    crew += q["crew_days"]
        jobs = [Job(q["asset_id"], q["priority"], q["risk_reduction"], q["cost_inr"], q["crew_days"],
                    q["first_report_age_h"], forced=q["asset_id"] in must, zone=q["zone"])
                for q in snap.queue]
        zone_cap = max(0.05, min(1.0, zone_cap_pct / 100))
        chosen, method, secs = solve(jobs, budget, crew_cap, snap.weights.get("cost_efficiency", 0.0), zone_cap=zone_cap)
        fc = fcfs(jobs, budget, crew_cap)
        byid = {j.id: j for j in jobs}
        qby = {q["asset_id"]: q for q in snap.queue}

        def tot(ids):
            return {"jobs": len(ids), "cost_inr": sum(byid[i].cost for i in ids),
                    "crew_days": round(sum(byid[i].crew_days for i in ids), 2),
                    "risk_removed": round(sum(byid[i].risk_removed for i in ids), 2)}

        opt_t, fc_t = tot(chosen), tot(fc)
        zone_spend: dict[str, int] = defaultdict(int)
        for i in chosen:
            zone_spend[qby[i]["zone_name"]] += byid[i].cost
        by_zone = sorted(({"zone": z, "cost_inr": c, "share": round(c / budget, 4) if budget else 0}
                          for z, c in zone_spend.items()), key=lambda r: -r["cost_inr"])
        sel = sorted(chosen, key=lambda i: qby[i]["rank"])
        type_spend: dict[str, int] = defaultdict(int)
        for i in chosen:
            type_spend[qby[i]["type"]] += byid[i].cost
        by_type = sorted(({"type": t, "cost_inr": c, "share": round(c / budget, 4) if budget else 0}
                          for t, c in type_spend.items()), key=lambda r: -r["cost_inr"])
        # Computed vs final order for the council record: the top 25 by either, plus every moved job.
        chosen_set = set(chosen)
        ranking = [{"asset_id": q["asset_id"], "name": q["name"], "computed_rank": q["base_rank"],
                    "final_rank": q["rank"], "index": q["index"], "override_id": q["override"]["id"] if q["override"] else None,
                    "in_package": q["asset_id"] in chosen_set}
                   for q in snap.queue if q["rank"] <= 25 or q["base_rank"] <= 25 or q["override"]]
        pid = self.repo.next_id(packages_t, "PK-", 4)
        total_risk = sum(j.priority for j in jobs)
        result = {
            "id": pid, "budget_inr": budget, "crews": crews, "days": days, "crew_capacity": crew_cap,
            "zone_cap_pct": round(zone_cap * 100, 1), "by_zone": by_zone,
            "method": method, "solve_seconds": secs, "weights_version": snap.weights_version,
            "weights": snap.weights, "policy_version": snap.weights_version, "actor_role": actor_role,
            "rain": {k: snap.rain[k] for k in ("active", "max_mm", "max_day", "source", "threshold", "days", "note")},
            "escalated_total": len(snap.escalated),
            "escalated_selected": [i for i in sel if i in snap.escalated],
            "must_include": must, "by_type": by_type, "ranking": ranking,
            "selected": [{k: qby[i][k] for k in ("rank", "asset_id", "name", "type", "zone_name", "priority", "index",
                                                  "risk_class", "reason", "cost_inr", "crew_days", "risk_reduction",
                                                  "contributions", "pof", "cof", "E", "D", "Q", "override", "job",
                                                  "report_count", "lonlat", "reason_core", "silent_ward", "zone")}
                         | {"risk_removed": round(byid[i].risk_removed, 2), "computed_rank": qby[i]["base_rank"],
                            "included_by": must.get(i), "escalated": i in snap.escalated} for i in sel],
            "totals": opt_t, "fcfs": {**fc_t, "asset_ids": fc},
            "multiplier": round(opt_t["risk_removed"] / fc_t["risk_removed"], 2) if fc_t["risk_removed"] else None,
            "queue_risk_total": round(total_risk, 1), "queue_size": len(jobs),
            "generated_at": now().isoformat(),
        }
        self.repo.add(packages_t, {"id": pid, "params": {"budget_lakh": budget_lakh, "crews": crews, "days": days,
                                                         "zone_cap_pct": zone_cap * 100, "actor_role": actor_role},
                                   "result": result, "created_at": now()})
        return result


def _internal_borders(fc: dict) -> dict:
    """Edges shared by two zones, without the outer arcs, so the map shows where zones meet
    rather than a ring of circles."""
    from shapely.geometry import mapping, shape
    from shapely.ops import linemerge, unary_union

    polys = [shape(f["geometry"]) for f in fc["features"]]
    outer = unary_union(polys).boundary.buffer(2e-6)
    inner = unary_union([p.boundary for p in polys]).difference(outer)
    if inner.geom_type == "MultiLineString":
        inner = linemerge(inner)
    return {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": mapping(inner)}]}


def _centroid(g):
    c = g if isinstance(g, Point) else (g.interpolate(0.5, normalized=True) if g.geom_type == "LineString" else g.centroid)
    return c.x, c.y


def _ov(o: dict | None) -> dict | None:
    if not o:
        return None
    return {"id": o["override_id"], "from_rank": o["original_rank"], "to_rank": o["new_rank"], "reason": o["reason"],
            "approver": o["approver"], "author": o["actor_role"].capitalize(), "actor_role": o["actor_role"],
            "policy_version": o["policy_version"], "created_at": o["created_at"].isoformat()}


__all__ = ["Engine", "APPROVERS", "RISK_LABELS", "m_to_geojson"]
