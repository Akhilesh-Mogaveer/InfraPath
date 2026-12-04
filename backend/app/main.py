"""InfraPath backend API. All routes live under /api (the frontend dev server proxies /api to this server)."""
from __future__ import annotations

import json
import time
from contextlib import asynccontextmanager
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field

from .core import DEMO_MODE, UPLOADS, Engine
from .engine.constants import APPROVERS, CATEGORIES, RISK_BREAKS, RISK_LABELS, TYPE_LABEL
from .engine.equity import SILENT_THRESHOLD
from .engine import monsoon
from .engine.scoring import DEFAULT_WEIGHTS, EQUITY_CAP, max_priority
from .engine.trust import EVIDENCE_SCALE, TRUST_WEIGHTS
from .repository import now, overrides as overrides_t, policy_versions as policy_t

engine: Engine | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global engine
    engine = Engine()
    yield


app = FastAPI(title="InfraPath API", version="1.0.0", lifespan=lifespan,
              description="Explainable maintenance prioritisation for Mangaluru demo zones.")
app.add_middleware(GZipMiddleware, minimum_size=1000)
api = APIRouter(prefix="/api")


def E() -> Engine:
    assert engine is not None
    return engine


def _iso(d):
    return d.isoformat() if d else None


# ---------------------------------------------------------------- reference data
@api.get("/meta")
def meta():
    e = E()
    return {
        "categories": [{"id": k, **v} for k, v in CATEGORIES.items()],
        "approvers": APPROVERS, "risk_breaks": RISK_BREAKS, "risk_labels": RISK_LABELS,
        "type_labels": TYPE_LABEL, "trust_weights": TRUST_WEIGHTS, "evidence_scale": EVIDENCE_SCALE,
        "silent_threshold": SILENT_THRESHOLD, "default_weights": DEFAULT_WEIGHTS,
        "zones": [{"id": z["id"], "name": z["name"]} for z in e.zones.values()],
        "seed": e.meta, "backend": e.repo.backend, "severity_model": e.model.name,
        "stories": e.meta.get("stories", {}), "demo_mode": DEMO_MODE,
        "monsoon": {"rain_sensitivity": monsoon.CONFIG["rain_sensitivity"],
                    "default_threshold_mm": monsoon.DEFAULT_THRESHOLD_MM,
                    "simulated_forecast_mm": monsoon.SIMULATED_MM},
    }


@api.get("/map/assets")
def map_assets():
    """Static geometry for every asset (cache-friendly); scores come from /map/scores."""
    e = E()
    feats = [{"type": "Feature", "id": i, "properties": {"id": a["id"], "type": a["type"], "provisional": a.get("provisional", False)},
              "geometry": a["_geojson"]} for i, a in enumerate(e.assets.values())]
    return JSONResponse({"type": "FeatureCollection", "features": feats})


@api.get("/map/scores")
def map_scores():
    s = E().snapshot
    return {"version": s.version, "scores": {aid: [sc.index, sc.risk_class] for aid, sc in s.scores.items()},
            "in_queue": [q["asset_id"] for q in s.queue]}


@api.get("/map/layers")
def map_layers():
    e = E()
    s = e.snapshot
    zones = json.loads(json.dumps(e.zones_fc))
    for f in zones["features"]:
        z = s.zones[f["properties"]["id"]]
        f["properties"].update(silent=z["silent"], Q=z["Q"])
    return {"zones": zones, "borders": e.borders_fc, "pois": e.pois_fc, "flood": e.flood_fc}


# ---------------------------------------------------------------- briefing
@api.get("/summary")
def summary():
    e = E()
    s = e.snapshot
    open_cases = sum(1 for c in s.case_info.values() if c["open"])
    high = sum(1 for sc in s.scores.values() if sc.risk_class >= 3)  # High + Severe
    severe = sum(1 for sc in s.scores.values() if sc.risk_class >= 4)
    silent = [z for z in s.zones.values() if z["silent"]]
    drains_escalated = sum(1 for a in s.escalated if e.assets[a]["type"] == "drain")
    escalated = len(s.escalated)
    return {
        "open_cases": open_cases, "reports_60d": sum(c["n"] for c in s.case_info.values() if c["open"]),
        "high_risk_assets": high, "severe_assets": severe, "assets_total": len(s.scores), "queue_size": len(s.queue),
        "silent_wards": [{"id": z["id"], "name": z["name"], "Q": z["Q"]} for z in silent],
        "rain": s.rain, "escalated": escalated, "drains_escalated": drains_escalated,
        "roads_escalated": escalated - drains_escalated,
        "weights_version": s.weights_version, "computed_ms": s.computed_ms, "version": s.version,
    }


# The checklist's long type names are accepted alongside the short keys used internally.
TYPE_ALIAS = {"road_segment": "road", "drain_reach": "drain", "water_line": "water", "streetlight": "streetlight",
              "building": "building", "road": "road", "drain": "drain", "water": "water"}


@api.get("/queue")
def queue(zone: str | None = None, limit: int = Query(20, ge=1, le=2000), offset: int = 0,
          type: str | None = None, escalated: bool = False):
    t0 = time.perf_counter()
    s = E().snapshot
    items = s.queue
    if zone:
        items = [q for q in items if q["zone"] == zone or q["zone_name"].lower() == zone.lower()]
    if escalated:
        items = [q for q in items if q["escalated"]]
    counts = {t: 0 for t in ("road", "drain", "streetlight", "water", "building")}
    for q in items:
        counts[q["type"]] += 1
    if type:
        t = TYPE_ALIAS.get(type)
        if t is None:
            raise HTTPException(422, f"Unknown asset type {type}")
        items = [q for q in items if q["type"] == t]
    return {"version": s.version, "weights_version": s.weights_version, "total": len(items),
            "queue_size": len(s.queue), "rain_active": s.rain["active"], "type_counts": counts,
            "escalated_total": len(s.escalated), "items": items[offset:offset + limit],
            "elapsed_ms": round((time.perf_counter() - t0) * 1000, 2)}


def _report_view(e: Engine, r: dict, public: bool = False) -> dict:
    s = e.snapshot
    t = s.trust.get(r["id"], {})
    out = {
        "id": r["id"], "case_id": r["case_id"], "category": r["category"], "created_at": _iso(r["created_at"]),
        "gps_accuracy_m": r["gps_accuracy_m"], "photo": r["photo"],
        "photo_url": f"/api/photos/{r['photo_path']}" if r.get("photo_path") else None,
        "phash": r["phash"], "severity": r["severity"], "severity_conf": r["severity_conf"], "model": r["model"],
        "trust": t.get("trust"), "components": t.get("components"), "duplicate": t.get("duplicate"),
        "note": r["note"] or "", "snap_distance_m": r["snap_distance_m"],
    }
    if not public:
        out["reporter_history"] = ("flagged before" if r["reporter_flagged"] else
                                   f"{r['reporter_valid_reports']} earlier valid reports" if r["reporter_valid_reports"] else "first report")
    return out


def _asset_or_404(aid: str) -> dict:
    a = E().assets.get(aid)
    if not a:
        raise HTTPException(404, f"No asset {aid}")
    return a


def _asset_detail(aid: str) -> dict:
    e = E()
    a = _asset_or_404(aid)
    s = e.snapshot
    sc = s.scores[aid]
    q = next((x for x in s.queue if x["asset_id"] == aid), None)
    reps = sorted(e.reports_for(aid), key=lambda r: r["created_at"], reverse=True)
    cases = [s.case_info[c] for c in s.asset_cases.get(aid, [])]
    props = {k: v for k, v in a.items() if not k.startswith("_")}
    age = 2026 - a["install_year"]
    return {
        "asset": props, "name": e.asset_name(a), "type_label": TYPE_LABEL[a["type"]],
        "zone_name": e.zones[a["zone"]]["name"], "geometry": a["_geojson"], "age_years": age,
        "rank": s.rank_of.get(aid), "queue_size": len(s.queue), "in_queue": q is not None,
        "priority": sc.priority, "index": sc.index, "risk_class": sc.risk_class, "pof": sc.pof, "cof": sc.cof,
        "escalated": aid in s.escalated, "cascade_from": sc.cascade_from, "dry_rank": s.dry_rank.get(aid),
        "E": sc.E, "D": sc.D, "Q": sc.Q, "contributions": sc.contributions,
        "reason": s.reasons.get(aid) or _reason_for(aid),
        "cases": [{**c, "first_at": _iso(c["first_at"]), "last_at": _iso(c["last_at"])} for c in cases],
        "reports": [_report_view(e, r) for r in reps],
        "override": q["override"] if q else None, "base_rank": q["base_rank"] if q else None,
    }


def _reason_for(aid: str) -> str:
    from .engine.scoring import reason

    e = E()
    s = e.snapshot
    a = e.assets[aid]
    ids = [c for c in s.asset_cases.get(aid, []) if s.case_info[c]["open"]]
    n = sum(s.case_info[c]["n"] for c in ids)
    ns = sum(s.case_info[c]["n_strong"] for c in ids)
    eff = sum(s.case_info[c]["sum_trust"] for c in ids)
    return reason(a, s.scores[aid], e.zone_rain(aid), e.zones[a["zone"]]["name"], n, ns, eff)


@api.get("/assets/{aid}")
def asset(aid: str):
    return _asset_detail(aid)


@api.get("/assets/{aid}/explain")
def explain(aid: str):
    e = E()
    a = _asset_or_404(aid)
    s = e.snapshot
    sc = s.scores[aid]
    w = s.weights
    cp = {k: v for k, v in sc.cof_parts.items() if not k.startswith("_")}
    zr = e.zone_rain(aid)
    return {
        "asset_id": aid, "priority": sc.priority, "index": sc.index, "risk_class": sc.risk_class,
        "max_priority": round(max_priority(w), 2),
        "formula": "Priority = PoF × CoF × (1 + w_e·E) × (1 + w_d·D) × min(1.25, 1 + w_q·Q)",
        "index_formula": "Priority index = Priority ÷ theoretical maximum × 100",
        "factors": sc.factors(a),
        "D_explain": s.d_why.get(aid),
        "rain": {"zone": zr["name"], "max_mm": zr["max_mm"], "max_day": zr["max_day"], "active": zr["active"],
                 "source": zr["source"], "threshold": s.rain["threshold"]},
        "escalated": aid in s.escalated, "cascade_from": sc.cascade_from, "severity": sc.severity,
        "terms": {
            "PoF": sc.pof, "CoF": sc.cof, "E": sc.E, "D": sc.D, "Q": sc.Q,
            "w_e": w["evidence"], "w_d": w["flood"], "w_q": w["equity"],
            "evidence_factor": round(1 + w["evidence"] * sc.E, 4), "monsoon_factor": round(1 + w["flood"] * sc.D, 4),
            "equity_factor": round(min(EQUITY_CAP, 1 + w["equity"] * sc.Q), 4),
        },
        "pof_parts": {k: round(v, 3) for k, v in sc.pof_parts.items() if not k.startswith("_")},
        "cof_parts": {k: round(v, 3) for k, v in cp.items()},
        "sensitive": {"kind": sc.cof_parts.get("_kind"), "distance_m": sc.cof_parts.get("_dist"), "name": sc.cof_parts.get("_name")},
        "contributions": sc.contributions, "reason": s.reasons.get(aid) or _reason_for(aid),
        "weights_version": s.weights_version,
    }


SIM_LABEL = "Projection uses a configurable risk-growth assumption, not a validated flood model."


@api.get("/assets/{aid}/simulate")
def simulate(aid: str, days: int = Query(60, ge=0, le=60)):
    _asset_or_404(aid)
    e = E()
    sim = e.simulate(aid, 60)
    series = sim["series"]
    return {"asset_id": aid, "monsoon": sim["rain_active"], "series": series, "at": series[days],
            "readouts": [series[d] for d in (0, 15, 30)], "assumption": sim["assumption"],
            "D": e.snapshot.scores[aid].D, "label": SIM_LABEL}


# ---------------------------------------------------------------- citizen
@api.post("/reports")
async def post_report(lat: float = Form(...), lon: float = Form(...), category: str = Form(...),
                      gps_accuracy_m: float | None = Form(None), note: str = Form(""),
                      reporter: str = Form("anon"), photo: UploadFile | None = File(None)):
    data = await photo.read() if photo is not None else None
    if data is not None and len(data) > 12 * 1024 * 1024:
        raise HTTPException(413, "Photo is larger than 12 MB")
    try:
        return E().submit_report(lon=lon, lat=lat, category=category, accuracy_m=gps_accuracy_m,
                                 photo=data or None, note=note, reporter=reporter[:64] or "anon")
    except ValueError as ex:
        raise HTTPException(422, str(ex)) from ex


def _case(cid: str, public: bool):
    e = E()
    s = e.snapshot
    c = s.case_info.get(cid)
    if not c:
        raise HTTPException(404, f"No case {cid}")
    a = e.assets[c["asset_id"]]
    reps = [r for r in e.reports_for(c["asset_id"]) if r["case_id"] == cid]
    status = "Scheduled" if c["status"] == "scheduled" else ("Closed" if not c["open"] else "Open · in queue")
    return {
        "case_id": cid, "category": c["category"], "category_label": CATEGORIES[c["category"]]["label"],
        "status": status, "asset_id": a["id"], "asset_name": e.asset_name(a), "zone_name": e.zones[a["zone"]]["name"],
        "provisional": a.get("provisional", False), "rank": s.rank_of.get(a["id"]), "queue_size": len(s.queue),
        "priority": s.scores[a["id"]].priority, "index": s.scores[a["id"]].index,
        "risk_class": s.scores[a["id"]].risk_class,
        "reason": s.reasons.get(a["id"]) or _reason_for(a["id"]), "contributions": s.scores[a["id"]].contributions,
        "report_count": c["n"], "corroborating": c["n_strong"], "evidence": c["E"], "sum_trust": c["sum_trust"],
        "first_at": _iso(c["first_at"]), "last_at": _iso(c["last_at"]),
        "reports": [_report_view(e, r, public=True) for r in sorted(reps, key=lambda r: r["created_at"], reverse=True)],
        "geometry": a["_geojson"],
    }


@api.get("/cases/{cid}")
def get_case(cid: str):
    return _case(cid, public=False)


@api.get("/track/{cid}")
def track(cid: str):
    """Public tracker. Never exposes reporter identity or history."""
    return _case(cid, public=True)


@api.get("/photos/{name}")
def photo(name: str):
    p = (UPLOADS / name).resolve()
    if UPLOADS.resolve() not in p.parents or not p.exists():
        raise HTTPException(404)
    return FileResponse(p, media_type="image/jpeg")


# ---------------------------------------------------------------- planner
class OptimizeIn(BaseModel):
    budget_lakh: float = Field(15, gt=0, le=10000)
    crews: int = Field(4, ge=1, le=200)
    days: int = Field(7, ge=1, le=365)
    zone_cap_pct: float = Field(40, ge=5, le=100)


@api.post("/optimize")
def optimize(body: OptimizeIn):
    with E().lock:
        return E().optimize(body.budget_lakh, body.crews, body.days, body.zone_cap_pct)


# ---------------------------------------------------------------- equity
@api.get("/equity")
def equity():
    s = E().snapshot
    zones = sorted(s.zones.values(), key=lambda z: -z["Q"])
    return {"threshold": SILENT_THRESHOLD, "zones": zones,
            "method": "Q = max(0, risk percentile − complaint percentile); silent if Q > 0.25"}


# ---------------------------------------------------------------- policy
class PolicyIn(BaseModel):
    safety: float = Field(ge=0, le=3)
    flood: float = Field(ge=0, le=3)
    evidence: float = Field(ge=0, le=3)
    equity: float = Field(ge=0, le=3)
    cost_efficiency: float = Field(ge=0, le=1)
    rain_threshold_mm: float = Field(monsoon.DEFAULT_THRESHOLD_MM, ge=5, le=200)
    author: str = Field("Commissioner", max_length=64)
    note: str = Field("", max_length=300)


def _versions():
    vs = E().repo.policy_versions()
    out = []
    prev = None
    for v in vs:
        diff = {k: [prev[k], v["weights"][k]] for k in v["weights"] if prev and prev.get(k) != v["weights"][k]} if prev else {}
        out.append({"version": v["version"], "weights": v["weights"], "author": v["author"], "note": v["note"],
                    "created_at": _iso(v["created_at"]), "diff": diff})
        prev = v["weights"]
    return out


@api.get("/policy")
def get_policy():
    e = E()
    v, w = e.policy()
    return {"version": v, "weights": w, "versions": list(reversed(_versions()))}


class PreviewIn(BaseModel):
    safety: float = Field(ge=0, le=3)
    flood: float = Field(ge=0, le=3)
    evidence: float = Field(ge=0, le=3)
    equity: float = Field(ge=0, le=3)
    cost_efficiency: float = Field(ge=0, le=1)
    rain_threshold_mm: float = Field(monsoon.DEFAULT_THRESHOLD_MM, ge=5, le=200)


@api.post("/policy/preview")
def preview_policy(body: PreviewIn):
    """Rank changes these weights would cause, without saving a version."""
    return E().preview_ranks(body.model_dump())


@api.put("/policy")
def put_policy(body: PolicyIn):
    e = E()
    with e.lock:
        v, w = e.policy()
        new = {k: round(getattr(body, k), 3) for k in DEFAULT_WEIGHTS}
        if new == {k: round(w[k], 3) for k in DEFAULT_WEIGHTS}:
            return get_policy()
        e.repo.add(policy_t, {"version": v + 1, "weights": new, "author": body.author or "Commissioner",
                              "note": body.note, "created_at": now()})
        e.recompute()
    return get_policy()


# ---------------------------------------------------------------- overrides
class OverrideIn(BaseModel):
    asset_id: str
    to_rank: int = Field(ge=1)
    reason: str = Field(min_length=15, max_length=500)
    approver: str
    author: str = Field("Engineer", max_length=64)


@api.post("/overrides")
def post_override(body: OverrideIn):
    e = E()
    if body.approver not in APPROVERS:
        raise HTTPException(422, "Choose an approver from the list.")
    if len(body.reason.strip()) < 15:
        raise HTTPException(422, "Give a reason of at least 15 characters.")
    with e.lock:
        s = e.snapshot
        if body.asset_id not in s.rank_of:
            raise HTTPException(422, "Only assets in the queue can be moved.")
        fr = s.rank_of[body.asset_id]
        to = min(body.to_rank, len(s.queue))
        if to == fr:
            raise HTTPException(422, "The asset is already at that rank.")
        row = e.repo.add(overrides_t, {"asset_id": body.asset_id, "from_rank": fr, "to_rank": to,
                                       "reason": body.reason.strip(), "approver": body.approver,
                                       "author": body.author, "weights_version": s.weights_version,
                                       "created_at": now()})
        e.recompute()
    return {"ok": True, "override": {**row, "created_at": _iso(row["created_at"])}, "rank": e.snapshot.rank_of[body.asset_id]}


@api.get("/overrides")
def get_overrides():
    e = E()
    rows = e.repo.overrides()
    return {"items": [{**o, "created_at": _iso(o["created_at"]),
                       "asset_name": e.asset_name(e.assets[o["asset_id"]]) if o["asset_id"] in e.assets else o["asset_id"],
                       "current_rank": e.snapshot.rank_of.get(o["asset_id"])} for o in reversed(rows)]}


# ---------------------------------------------------------------- weather + demo
@api.get("/weather")
def weather():
    return E().snapshot.rain


class RainIn(BaseModel):
    on: bool


@api.post("/demo/rain")
def demo_rain(body: RainIn):
    e = E()
    with e.lock:
        e.repo.set("rain_simulated", body.on)
        e.recompute()
    return summary()


@api.post("/demo/reset")
def demo_reset():
    secs = E().reset()
    return {"ok": True, "seconds": secs}


@api.post("/demo/scripted-report")
def demo_scripted():
    """A blocked-drain report at Pumpwell junction, as a citizen would file it."""
    e = E()
    a = e.assets["D-14"]
    lon, lat = a["_geojson"]["coordinates"][len(a["_geojson"]["coordinates"]) // 2]
    return e.submit_report(lon=lon + 0.00012, lat=lat + 0.00008, category="drain_blockage", accuracy_m=6,
                           photo=None, note="Drain mouth choked with silt and plastic; water over the footpath.",
                           reporter="demo-citizen")


# ---------------------------------------------------------------- export
@api.get("/export/justification.pdf")
def export_pdf(packageId: str | None = None):
    from .pdf import build_pdf

    e = E()
    pkg = e.repo.package(packageId) if packageId else e.repo.latest_package()
    if not pkg:
        raise HTTPException(404, "Compute a work package first.")
    data = build_pdf(pkg["result"], e.repo.overrides(), e, _versions())
    fname = f"InfraPath-justification-{pkg['id']}.pdf"
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{fname}"'})


@api.get("/health")
def health():
    e = E()
    return {"ok": True, "backend": e.repo.backend, "assets": len(e.assets), "version": e.snapshot.version,
            "recompute_ms": e.snapshot.computed_ms}


app.include_router(api)
