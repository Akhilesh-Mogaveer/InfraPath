"""InfraPath engine state: static geography + mutable records -> ranked, explained queue."""
from __future__ import annotations

import json
import os
import threading
import time
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
from shapely.geometry import Point, shape
from shapely.strtree import STRtree

from concurrent.futures import ThreadPoolExecutor

from .engine import delay as delay_mod
from .engine import monsoon
from .engine.constants import (
    APPROVERS, CATEGORIES, DESIGN_LIFE, QUEUE_CONDITION_THRESHOLD, RISK_LABELS, TYPE_LABEL, risk_class,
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
    ROOT, Repository, cases as cases_t, now, overrides as overrides_t, packages as packages_t,
    policy_versions as policy_t, provisional as provisional_t, reports as reports_t,
)

SEED = ROOT / "data" / "seed"
CACHE = ROOT / "data" / "cache"
UPLOADS = ROOT / "data" / "uploads"
OPEN_CASE_DAYS = 60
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
            self.repo.add(policy_t, {"version": 1, "weights": dict(DEFAULT_WEIGHTS), "author": "System default",
                                     "note": "Initial policy", "created_at": ts})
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
        return round(time.perf_counter() - t0, 3)

    def _seed_override(self, ts) -> None:
        """One recorded override in the demo data, so the ledger and the queue tag are never empty:
        a central road segment moved up for the Dasara procession route."""
        snap = self.snapshot
        central = {z for z, zz in self.zones.items() if zz["name"] in ("Hampankatta", "Kodialbail")}
        pick = next((q for q in snap.queue if q["type"] == "road" and q["zone"] in central and 10 <= q["rank"] <= 40), None)
        if pick is None:
            return
        self.repo.add(overrides_t, {"asset_id": pick["asset_id"], "from_rank": pick["rank"], "to_rank": 4,
                                    "reason": "Moved up for Dasara procession route", "approver": "Commissioner",
                                    "author": "Commissioner", "weights_version": snap.weights_version,
                                    "created_at": ts - timedelta(hours=26)})
        self.recompute()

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
            ovs = self.repo.overrides()
            latest: dict[str, dict] = {}
            for o in ovs:
                latest[o["asset_id"]] = o
            order = list(members)
            for o in sorted(latest.values(), key=lambda o: o["id"]):
                if o["asset_id"] in order:
                    order.remove(o["asset_id"])
                    order.insert(max(0, min(len(order), o["to_rank"] - 1)), o["asset_id"])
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
                      photo: bytes | None, note: str, reporter: str) -> dict:
        if category not in CATEGORIES:
            raise ValueError("unknown category")
        with self.lock:
            ts = now()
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
            joined = case is not None
            if case is None:
                cid = f"C-{len(cs) + 1:04d}"
                self.repo.add(cases_t, {"id": cid, "asset_id": asset_id, "category": category, "status": "open",
                                        "created_at": ts})
            else:
                cid = case["id"]

            sev, conf = self.model.predict(photo, category)
            ph = dhash(photo) if photo else None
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
            }

    # ------------------------------------------------------------ optimizer
    def optimize(self, budget_lakh: float, crews: int, days: int, zone_cap_pct: float = 40.0) -> dict:
        snap = self.snapshot
        budget = int(round(budget_lakh * 100000))
        crew_cap = float(crews * days)
        jobs = [Job(q["asset_id"], q["priority"], q["risk_reduction"], q["cost_inr"], q["crew_days"],
                    q["first_report_age_h"], forced=bool(q["override"] and q["override"]["to_rank"] < q["override"]["from_rank"]),
                    zone=q["zone"])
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
        pid = self.repo.next_id(packages_t, "PK-", 4)
        total_risk = sum(j.priority for j in jobs)
        result = {
            "id": pid, "budget_inr": budget, "crews": crews, "days": days, "crew_capacity": crew_cap,
            "zone_cap_pct": round(zone_cap * 100, 1), "by_zone": by_zone,
            "method": method, "solve_seconds": secs, "weights_version": snap.weights_version,
            "weights": snap.weights, "rain": {k: snap.rain[k] for k in ("active", "max_mm", "max_day", "source")},
            "selected": [{k: qby[i][k] for k in ("rank", "asset_id", "name", "type", "zone_name", "priority", "index",
                                                  "risk_class", "reason", "cost_inr", "crew_days", "risk_reduction",
                                                  "contributions", "pof", "cof", "E", "D", "Q", "override", "job",
                                                  "report_count", "lonlat", "reason_core", "silent_ward", "zone")}
                         | {"risk_removed": round(byid[i].risk_removed, 2)} for i in sel],
            "totals": opt_t, "fcfs": {**fc_t, "asset_ids": fc},
            "multiplier": round(opt_t["risk_removed"] / fc_t["risk_removed"], 2) if fc_t["risk_removed"] else None,
            "queue_risk_total": round(total_risk, 1), "queue_size": len(jobs),
            "generated_at": now().isoformat(),
        }
        self.repo.add(packages_t, {"id": pid, "params": {"budget_lakh": budget_lakh, "crews": crews, "days": days,
                                                         "zone_cap_pct": zone_cap * 100},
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
    return {"id": o["id"], "from_rank": o["from_rank"], "to_rank": o["to_rank"], "reason": o["reason"],
            "approver": o["approver"], "author": o["author"], "created_at": o["created_at"].isoformat()}


__all__ = ["Engine", "APPROVERS", "RISK_LABELS", "m_to_geojson"]
