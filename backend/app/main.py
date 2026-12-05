"""InfraPath backend API. All routes live under /api (the frontend dev server proxies /api to this server)."""
from __future__ import annotations

import inspect
import json
import os
import time
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field

from .api.assets import router as m1_assets_router
from .api.cases import router as m1_cases_router
from .api.evidence import router as m1_evidence_router
from .api.reports import router as m1_reports_router
from .api.ward_equity import router as m1_ward_equity_router
from .core import ACTOR_ROLES, DEMO_MODE, UPLOADS, Engine
from .database.repositories import Member1Repository
from .engine.constants import APPROVERS, CATEGORIES, RISK_BREAKS, RISK_LABELS, TYPE_LABEL
from .engine.equity import SILENT_THRESHOLD
from .engine import monsoon
from .engine.scoring import DEFAULT_WEIGHTS, EQUITY_CAP, max_priority
from .engine.trust import EVIDENCE_SCALE, TRUST_WEIGHTS
from .ingestion import (
    build_analytics as municipal_analytics,
    build_profiling_analytics as municipal_profiling_analytics,
    build_risk_intelligence as municipal_risk_intelligence,
    build_summary as municipal_summary,
    export_profiling_artifact as municipal_export_profiling_artifact,
    export_records_csv as municipal_export_csv,
    export_work_package_csv as municipal_export_work_package_csv,
    fetch_reference_data as municipal_fetch_reference_data,
    ingest_source as municipal_ingest_source,
    list_merged_sources as municipal_list_sources,
    load_reference_data as municipal_load_reference_data,
    optimize_municipal_work_package as municipal_optimize_work_package,
    query_records as municipal_query_records,
    save_repair_estimate as municipal_save_repair_estimate,
    save_risk_review as municipal_save_risk_review,
    upsert_override as municipal_upsert_override,
    validate_source as municipal_validate_source,
)
from .repository import HASHED_FIELDS, now, overrides as overrides_t, policy_versions as policy_t
from .auth import router as auth_router
from .ops import router as ops_router
from .proofs import router as proofs_router
from .demo import router as demo_router
from .complaint_status import router as status_router

engine: Engine | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global engine
    engine = Engine()
    map_assets()  # build the lean map geometry once, before the first visitor asks for it
    from .auth import accounts
    accounts()  # seed the demo sign-in accounts
    from .ops import seed_history
    seed_history()
    from .demo import seed_proofs
    seed_proofs()
    yield


_app_kwargs: dict = {
    "title": "InfraPath API",
    "version": "1.0.0",
    "lifespan": lifespan,
    "description": "Explainable maintenance prioritisation for Mangaluru demo zones.",
}
if "telemetry" in inspect.signature(FastAPI.__init__).parameters:
    _app_kwargs["telemetry"] = {"logs": False, "tracing": False, "metrics": False}

app = FastAPI(**_app_kwargs)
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


# about 5 m at Mangaluru's latitude; 5 decimals is about 1 m, finer than the map ever draws
_SIMPLIFY_DEG = 4.5e-5


def _round_coords(c):
    return round(c, 5) if isinstance(c, float) else [_round_coords(x) for x in c]


def _lean(geojson: dict) -> dict:
    """Map-only copy of a geometry: simplified to about 5 m and rounded to 5 decimals."""
    from shapely.geometry import mapping, shape

    if geojson["type"] != "Point":
        geojson = mapping(shape(geojson).simplify(_SIMPLIFY_DEG, preserve_topology=True))
    return {"type": geojson["type"], "coordinates": _round_coords(json.loads(json.dumps(geojson["coordinates"])))}


@api.get("/map/assets")
def map_assets():
    """Static geometry for every asset (cache-friendly); scores come from /map/scores."""
    e = E()
    cached = getattr(e, "_map_assets", None)
    if cached is None or cached[0] != len(e.assets):
        feats = [{"type": "Feature", "id": i, "properties": {"id": a["id"], "type": a["type"], "provisional": a.get("provisional", False)},
                  "geometry": _lean(a["_geojson"])} for i, a in enumerate(e.assets.values())]
        cached = (len(e.assets), json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")))
        e._map_assets = cached
    return Response(cached[1], media_type="application/json")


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
    return {"zones": zones, "flood": {**e.flood_fc, "features": [{**f, "geometry": _lean(f["geometry"])} for f in e.flood_fc["features"]]}}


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
                      description: str | None = Form(None), infrastructure_type: str | None = Form(None),
                      reporter: str = Form("anon"), photo: UploadFile | None = File(None)):
    data = await photo.read() if photo is not None else None
    max_bytes = E().m1.settings.max_upload_bytes
    if data is not None and len(data) > max_bytes:
        raise HTTPException(413, f"Photo is larger than {max_bytes // (1024 * 1024)} MB")
    text_note = description if (description is not None and description.strip()) else note
    try:
        return E().submit_report(lon=lon, lat=lat, category=category, accuracy_m=gps_accuracy_m,
                                 photo=data, note=text_note, reporter=reporter[:64] or "anon",
                                 infrastructure_type=infrastructure_type)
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
    m1_case_extra = {}
    if not public:
        with e.m1_db.session_scope() as session:
            m1c = Member1Repository(session).get_case(cid)
            if m1c is not None:
                m1_case_extra = {
                    "ward_id": m1c.ward_id,
                    "issue_category": m1c.issue_category,
                    "linked_report_ids": [r["id"] for r in sorted(reps, key=lambda r: r["created_at"])],
                    "number_of_reports": m1c.number_of_reports,
                    "independent_report_count": m1c.independent_report_count,
                    "duplicate_report_count": m1c.duplicate_report_count,
                    "evidence_trust_score": m1c.evidence_trust_score,
                    "ai_severity": m1c.ai_severity,
                    "asset_matching_status": m1c.asset_matching_status,
                    "created_timestamp": _iso(m1c.created_at),
                    "updated_timestamp": _iso(m1c.updated_at),
                    "verification_status": m1c.verification_status,
                    "maintenance_status": m1c.maintenance_status,
                }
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
        **m1_case_extra,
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
    kinds = {".pdf": "application/pdf", ".png": "image/png", ".webp": "image/webp"}
    return FileResponse(p, media_type=kinds.get(p.suffix.lower(), "image/jpeg"))


# ---------------------------------------------------------------- planner
class OptimizeIn(BaseModel):
    budget_lakh: float = Field(15, gt=0, le=10000)
    crews: int = Field(4, ge=1, le=200)
    days: int = Field(7, ge=1, le=365)
    zone_cap_pct: float = Field(40, ge=5, le=100)
    actor_role: str = Field("commissioner", max_length=32)


@api.post("/optimize")
def optimize(body: OptimizeIn):
    with E().lock:
        return E().optimize(body.budget_lakh, body.crews, body.days, body.zone_cap_pct, body.actor_role)


@api.get("/packages")
def list_packages():
    """Recent work packages, for the override form's optional "affected work package" link."""
    return {"items": [{"id": p["id"], "params": p["params"], "created_at": _iso(p["created_at"])}
                      for p in E().repo.packages()[:20]]}


def _signoff(pid: str) -> dict | None:
    return E().repo.get(f"signoff:{pid}")


@api.get("/packages/latest")
def latest_package():
    """The most recent package with its totals and sign-off, for the Commissioner home page."""
    p = E().repo.latest_package()
    if not p:
        return {"package": None}
    r = p["result"]
    keep = ("id", "budget_inr", "crews", "days", "crew_capacity", "zone_cap_pct", "method", "solve_seconds",
            "policy_version", "totals", "fcfs", "multiplier", "must_include", "by_zone", "generated_at")
    return {"package": {k: r.get(k) for k in keep} | {"params": p["params"], "signoff": _signoff(p["id"])}}


class SignoffIn(BaseModel):
    actor_role: str = ""
    note: str = Field("", max_length=300)


@api.post("/packages/{pid}/signoff")
def signoff_package(pid: str, body: SignoffIn):
    """Marks a package ready for council. Only the commissioner may do this, once per package.
    The printed PDF still carries a blank wet-signature block; this records the in-app approval."""
    e = E()
    if body.actor_role != "commissioner":
        raise HTTPException(403, "Only the commissioner can sign off a work package.")
    if not e.repo.package(pid):
        raise HTTPException(404, f"No work package {pid}.")
    if _signoff(pid):
        raise HTTPException(409, f"{pid} is already signed off.")
    rec = {"package_id": pid, "by": "Commissioner", "at": now().isoformat(), "note": body.note.strip(),
           "policy_version": e.snapshot.weights_version}
    e.repo.set(f"signoff:{pid}", rec)
    return {"ok": True, "signoff": rec, "message": f"{pid} signed off for council."}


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


WEIGHT_LABEL = {"safety": "Safety", "flood": "Flood risk", "evidence": "Citizen evidence", "equity": "Equity",
                "cost_efficiency": "Cost-efficiency", "rain_threshold_mm": "Rain threshold (mm)"}


def _versions():
    out = []
    for v in E().repo.policy_versions():
        prev = v["previous_weights_json"]
        cur = {**DEFAULT_WEIGHTS, **v["weights"]}
        diff = ({k: [{**DEFAULT_WEIGHTS, **prev}[k], cur[k]] for k in DEFAULT_WEIGHTS
                 if {**DEFAULT_WEIGHTS, **prev}[k] != cur[k]} if prev else {})
        out.append({"version": v["version"], "label": f"v{v['version']}", "weights": cur,
                    "previous_weights": prev, "rain_threshold_mm": v["rain_threshold_mm"],
                    "author": v["updated_by"], "updated_by": v["updated_by"], "note": v["note"],
                    "created_at": _iso(v["created_at"]), "diff": diff,
                    "diff_text": ", ".join(f"{WEIGHT_LABEL.get(k, k)} {a:.2f} → {b:.2f}" for k, (a, b) in diff.items())})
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
        e.repo.add_policy_version(weights=new, updated_by=body.author or "Commissioner", note=body.note,
                                  created_at=now())
        e.recompute()
    return get_policy()


# ---------------------------------------------------------------- F7 overrides and ledger
class OverrideIn(BaseModel):
    asset_id: str
    to_rank: int = Field(ge=1)
    reason: str = Field(max_length=500)
    approver: str = ""
    actor_role: str = ""
    package_id: str | None = None


class RevertIn(BaseModel):
    reason: str = Field(max_length=500)
    approver: str = ""
    actor_role: str = ""


def _check_actor(reason: str, approver: str, actor_role: str) -> None:
    """The client disables the button until these hold; the server never relies on that."""
    if actor_role not in ACTOR_ROLES:
        raise HTTPException(403, "Only an Engineer or the Commissioner can override the queue.")
    if len(reason.strip()) < 15:
        raise HTTPException(422, "Give a reason of at least 15 characters.")
    if approver not in APPROVERS:
        raise HTTPException(422, f"Choose an approver: {', '.join(APPROVERS)}.")


def _ledger_view(e: Engine, o: dict) -> dict:
    return {
        **{k: v for k, v in o.items() if k != "seq"}, "id": o["override_id"], "created_at": _iso(o["created_at"]),
        "asset_name": e.asset_name(e.assets[o["asset_id"]]) if o["asset_id"] in e.assets else o["asset_id"],
        "current_rank": e.snapshot.rank_of.get(o["asset_id"]),
        "active": e.snapshot.overrides_by_asset.get(o["asset_id"], {}).get("override_id") == o["override_id"],
        "hash_prefix": o["entry_hash"][:12],
    }


@api.post("/overrides")
def post_override(body: OverrideIn):
    e = E()
    _check_actor(body.reason, body.approver, body.actor_role)
    if body.package_id and not e.repo.package(body.package_id):
        raise HTTPException(422, f"No work package {body.package_id}.")
    try:
        row = e.record_override(asset_id=body.asset_id, to_rank=body.to_rank, reason=body.reason,
                                approver=body.approver, actor_role=body.actor_role, package_id=body.package_id)
    except ValueError as ex:
        raise HTTPException(422, str(ex)) from ex
    return {"ok": True, "override": _ledger_view(e, row), "rank": e.snapshot.rank_of[body.asset_id],
            "message": f"Audit record {row['override_id']} created."}


@api.post("/overrides/{oid}/revert")
def revert_override(oid: str, body: RevertIn):
    e = E()
    _check_actor(body.reason, body.approver, body.actor_role)
    try:
        row = e.revert_override(oid, body.reason, body.approver, body.actor_role)
    except LookupError as ex:
        raise HTTPException(404, str(ex)) from ex
    except ValueError as ex:
        raise HTTPException(409, str(ex)) from ex
    return {"ok": True, "override": _ledger_view(e, row), "message": f"Audit record {row['override_id']} created."}


def _ledger_rows(asset: str | None, approver: str | None) -> list[dict]:
    e = E()
    rows = [_ledger_view(e, o) for o in reversed(e.repo.ledger())]  # newest first
    if asset:
        rows = [r for r in rows if asset.lower() in r["asset_id"].lower() or asset.lower() in r["asset_name"].lower()]
    if approver:
        rows = [r for r in rows if r["approver"] == approver]
    return rows


@api.get("/overrides")
def get_overrides(asset: str | None = None, approver: str | None = None):
    return {"items": _ledger_rows(asset, approver), "approvers": APPROVERS}


@api.get("/overrides/verify")
def verify_overrides():
    """Recomputes every entry's SHA-256 and checks each links to the one before."""
    return E().repo.verify_ledger()


@api.get("/overrides/verify/steps")
def verify_overrides_steps():
    """Each entry's link and recomputed hash, in ledger order, for the live check on the ledger tab."""
    return {"items": E().repo.verify_ledger_steps(), "fields": list(HASHED_FIELDS)}


@api.get("/overrides/export.csv")
def export_overrides(asset: str | None = None, approver: str | None = None):
    import csv
    import io

    from .pdf import IST

    cols = ["override_id", "kind", "reverts", "created_at_ist", "asset_id", "asset_name", "original_rank", "new_rank",
            "original_priority", "original_index_100", "policy_version", "reason", "approver", "actor_role",
            "package_id", "prev_hash", "entry_hash"]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(cols)
    for r in _ledger_rows(asset, approver):
        from datetime import datetime as _dt
        ist = _dt.fromisoformat(r["created_at"]).astimezone(IST).strftime("%Y-%m-%d %H:%M:%S IST")
        w.writerow([ist if c == "created_at_ist" else r.get(c, "") for c in cols])
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="infrapath-override-ledger.csv"'})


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
    from .demo import seed_proofs
    from .ops import seed_history

    def seed() -> bool:
        seed_history()
        return seed_proofs(rank=False) > 0

    secs = E().reset(seed)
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
def export_pdf(packageId: str | None = None, variant: Literal["full", "summary"] = "full"):
    from .pdf import build_pdf

    e = E()
    pkg = e.repo.package(packageId) if packageId else e.repo.latest_package()
    if not pkg:
        raise HTTPException(404, "Compute a work package first.")
    data = build_pdf({**pkg["result"], "signoff": _signoff(pkg["id"])}, e.repo.ledger(), e, _versions(), variant=variant, verify=e.repo.verify_ledger())
    kind = "report" if variant == "summary" else "justification"
    fname = f"InfraPath-{kind}-{pkg['id']}.pdf"
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{fname}"'})


# ---------------------------------------------------------------- municipal data intelligence
class MunicipalOverrideIn(BaseModel):
    scraping_permitted: bool | None = None
    reason: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=500)


class MunicipalRiskReviewIn(BaseModel):
    decision: Literal["pending_municipal_verification", "approved", "deferred", "rejected"]
    reason: str = Field(..., min_length=5, max_length=500)
    reviewer_role: str = Field(default="Municipal Official", min_length=2, max_length=120)
    adjusted_tier: Literal["Critical", "High", "Moderate", "Low"] | None = None


class MunicipalOptimizeIn(BaseModel):
    city: str = Field(default="Bengaluru", min_length=1, max_length=80)
    budget_inr: int = Field(default=500000, ge=0, le=500000000)
    crews: int = Field(default=4, ge=0, le=500)
    working_days: int = Field(default=7, ge=0, le=365)
    ward_budget_cap_pct: float | None = Field(default=None, gt=0, le=100)
    max_repairs_per_ward: int | None = Field(default=None, ge=1, le=500)
    include_non_infrastructure: bool = False
    require_verified_costs: bool = False


class MunicipalRepairEstimateIn(BaseModel):
    estimated_cost_inr: int = Field(..., ge=1, le=500000000)
    estimated_crew_days: float = Field(..., gt=0, le=3650)
    estimator_role: str = Field(default="Municipal Engineer", min_length=2, max_length=120)
    notes: str = Field(default="", max_length=500)


@api.get("/municipal/sources")
def municipal_sources(city: str | None = None):
    items = municipal_list_sources()
    if city:
        items = [s for s in items if s["city"].lower() == city.strip().lower()]
    groups = {
        "official_connection": sum(1 for s in items if s.get("source_category") == "official_connection"),
        "official_reference": sum(1 for s in items if s.get("source_category") == "official_reference"),
        "external_dataset": sum(1 for s in items if s.get("source_category") == "external_dataset"),
    }
    return {"items": items, "total": len(items), "groups": groups}


@api.get("/municipal/reference-data")
def municipal_reference_data(city: str = "Bengaluru", refresh: bool = False):
    if refresh:
        return municipal_fetch_reference_data(city=city)
    return municipal_load_reference_data(city=city)


@api.post("/municipal/reference-data/refresh")
def municipal_reference_data_refresh(city: str = "Bengaluru"):
    return municipal_fetch_reference_data(city=city)


@api.post("/municipal/sources/{source_id}/validate")
def municipal_validate(source_id: str):
    try:
        return municipal_validate_source(source_id).to_dict()
    except KeyError as ex:
        raise HTTPException(404, str(ex)) from ex


@api.post("/municipal/sources/{source_id}/ingest")
def municipal_ingest(source_id: str, validate_first: bool = True):
    try:
        return municipal_ingest_source(source_id, validate_first=validate_first)
    except KeyError as ex:
        raise HTTPException(404, str(ex)) from ex
    except PermissionError as ex:
        raise HTTPException(403, str(ex)) from ex
    except ValueError as ex:
        raise HTTPException(422, str(ex)) from ex


@api.put("/municipal/sources/{source_id}/override")
def municipal_override(source_id: str, body: MunicipalOverrideIn):
    try:
        updated = municipal_upsert_override(source_id, body.model_dump(exclude_none=True))
        return {"ok": True, "source_id": source_id, "override": updated}
    except KeyError as ex:
        raise HTTPException(404, str(ex)) from ex
    except PermissionError as ex:
        raise HTTPException(403, str(ex)) from ex


@api.get("/municipal/summary")
def get_municipal_summary(city: str = "Bengaluru"):
    return municipal_summary(city=city)


@api.get("/municipal/profiling")
def get_municipal_profiling(
    city: str = "Bengaluru",
    date_from: str | None = None,
    date_to: str | None = None,
    ward: str | None = None,
    category: str | None = None,
    status: str | None = None,
    include_anomaly_dates: bool = False,
):
    return municipal_profiling_analytics(
        city=city,
        date_from=date_from,
        date_to=date_to,
        ward=ward,
        category=category,
        status=status,
        include_anomaly_dates=include_anomaly_dates,
    )


@api.get("/municipal/profiling/export")
def export_municipal_profiling(
    city: str = "Bengaluru",
    artifact: str = "monthly_trends",
    format: Literal["json", "csv", "md"] = "json",
):
    try:
        data, media_type, filename = municipal_export_profiling_artifact(city=city, artifact=artifact, fmt=format)
    except KeyError as ex:
        raise HTTPException(404, str(ex)) from ex
    except ValueError as ex:
        raise HTTPException(400, str(ex)) from ex
    return Response(
        data,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@api.get("/municipal/risk")
def get_municipal_risk(
    city: str = "Bengaluru",
    ward: str | None = None,
    category: str | None = None,
):
    return municipal_risk_intelligence(city=city, ward=ward, category=category)


@api.put("/municipal/risk/recommendations/{recommendation_id}/review")
def review_municipal_risk_recommendation(
    recommendation_id: str,
    body: MunicipalRiskReviewIn,
    city: str = "Bengaluru",
):
    risk_data = municipal_risk_intelligence(city=city, limit=None)
    known_ids = {r["recommendation_id"] for r in risk_data.get("recommendations", [])}
    if recommendation_id not in known_ids:
        raise HTTPException(404, f"Unknown recommendation '{recommendation_id}' for {city}.")
    try:
        review = municipal_save_risk_review(
            recommendation_id,
            city=city,
            decision=body.decision,
            reason=body.reason,
            reviewer_role=body.reviewer_role,
            adjusted_tier=body.adjusted_tier,
        )
        return {"ok": True, "recommendation_id": recommendation_id, "review": review}
    except ValueError as ex:
        raise HTTPException(422, str(ex)) from ex


@api.post("/municipal/optimizer/run")
def run_municipal_optimizer(body: MunicipalOptimizeIn):
    return municipal_optimize_work_package(
        city=body.city,
        budget_inr=body.budget_inr,
        crews=body.crews,
        working_days=body.working_days,
        ward_budget_cap_pct=body.ward_budget_cap_pct,
        max_repairs_per_ward=body.max_repairs_per_ward,
        include_non_infrastructure=body.include_non_infrastructure,
        require_verified_costs=body.require_verified_costs,
    )


@api.put("/municipal/optimizer/estimates/{problem_id}")
def upsert_municipal_repair_estimate(
    problem_id: str,
    body: MunicipalRepairEstimateIn,
    city: str = "Bengaluru",
):
    risk_data = municipal_risk_intelligence(city=city, limit=None)
    known_ids = {r["recommendation_id"] for r in risk_data.get("recommendations", [])}
    if problem_id not in known_ids:
        raise HTTPException(404, f"Unknown repair problem '{problem_id}' for {city}.")
    try:
        est = municipal_save_repair_estimate(
            problem_id,
            city=city,
            estimated_cost_inr=body.estimated_cost_inr,
            estimated_crew_days=body.estimated_crew_days,
            estimator_role=body.estimator_role,
            notes=body.notes,
        )
        return {"ok": True, "problem_id": problem_id, "estimate": est}
    except ValueError as ex:
        raise HTTPException(422, str(ex)) from ex


@api.get("/municipal/optimizer/report.csv")
def export_municipal_work_package(
    city: str = "Bengaluru",
    budget_inr: int = Query(500000, ge=0, le=500000000),
    crews: int = Query(4, ge=0, le=500),
    working_days: int = Query(7, ge=0, le=365),
    ward_budget_cap_pct: float | None = Query(None, gt=0, le=100),
    max_repairs_per_ward: int | None = Query(None, ge=1, le=500),
    include_non_infrastructure: bool = False,
    require_verified_costs: bool = False,
):
    result = municipal_optimize_work_package(
        city=city,
        budget_inr=budget_inr,
        crews=crews,
        working_days=working_days,
        ward_budget_cap_pct=ward_budget_cap_pct,
        max_repairs_per_ward=max_repairs_per_ward,
        include_non_infrastructure=include_non_infrastructure,
        require_verified_costs=require_verified_costs,
    )
    if result.get("empty"):
        raise HTTPException(404, result.get("empty_reason") or f"No municipal work-package data for {city}.")
    csv_text = municipal_export_work_package_csv(result)
    slug = "".join(ch.lower() if ch.isalnum() else "-" for ch in city).strip("-") or "municipal"
    return Response(
        csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="municipal-work-package-{slug}.csv"'},
    )


@api.get("/municipal/analytics")
def get_municipal_analytics(
    city: str = "Bengaluru",
    source_id: str | None = None,
    category: str | None = None,
    ward: str | None = None,
    status: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    q: str | None = None,
):
    return municipal_analytics(
        city=city,
        source_id=source_id,
        category=category,
        ward=ward,
        status=status,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )


@api.get("/municipal/records")
def get_municipal_records(
    city: str = "Bengaluru",
    source_id: str | None = None,
    category: str | None = None,
    ward: str | None = None,
    status: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
):
    return municipal_query_records(
        city=city,
        page=page,
        page_size=page_size,
        source_id=source_id,
        category=category,
        ward=ward,
        status=status,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )


@api.get("/municipal/export.csv")
def export_municipal_csv(
    city: str = "Bengaluru",
    source_id: str | None = None,
    category: str | None = None,
    ward: str | None = None,
    status: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    q: str | None = None,
):
    csv_text = municipal_export_csv(
        city=city,
        source_id=source_id,
        category=category,
        ward=ward,
        status=status,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )
    slug = "".join(ch.lower() if ch.isalnum() else "-" for ch in city).strip("-") or "municipal"
    return Response(
        csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="municipal-records-{slug}.csv"'},
    )


@api.get("/health")
def health():
    e = E()
    return {"ok": True, "backend": e.repo.backend, "assets": len(e.assets), "version": e.snapshot.version,
            "recompute_ms": e.snapshot.computed_ms}


app.include_router(api)
app.include_router(auth_router)
app.include_router(ops_router)
app.include_router(proofs_router)
app.include_router(status_router)
app.include_router(demo_router)
app.include_router(m1_reports_router)
app.include_router(m1_assets_router)
app.include_router(m1_cases_router)
app.include_router(m1_evidence_router)
app.include_router(m1_ward_equity_router)


# ------------------------------------------------------------ the website, for single-server hosting
# When INFRAPATH_WEB_DIST names a built frontend (the Docker image sets it), this server also serves the
# website, so one address runs the whole app. Local development keeps Vite in front and leaves it unset.
_WEB_DIST = os.environ.get("INFRAPATH_WEB_DIST")
if _WEB_DIST and Path(_WEB_DIST, "index.html").is_file():
    _web_root = Path(_WEB_DIST).resolve()

    @app.get("/{path:path}", include_in_schema=False)
    def web(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not found")
        f = (_web_root / path).resolve()
        if path and f.is_file() and f.is_relative_to(_web_root):
            # Vite fingerprints everything under assets/, so it can be cached for good
            cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
            return FileResponse(f, headers={"Cache-Control": cache})
        return FileResponse(_web_root / "index.html", headers={"Cache-Control": "no-cache"})
