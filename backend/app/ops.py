"""Day-to-day operations on top of the ranking engine: grievances, field tasks, inspections, emergencies and
the citizen's own reports.

Nothing here keeps a second copy of the city. A grievance is a case the engine already holds; a task is a job
in the ranked queue; an emergency is an asset the rain forecast escalated, or an incident a member of staff
registered. What people do to them (assign, move on, attach a photo) is written to the append-only
workflow_events table, and the current state is read back from those events.
"""
from __future__ import annotations

import io
import math
from datetime import datetime, timedelta

from fastapi import APIRouter, File, Form, Header, HTTPException, Query, UploadFile
from pydantic import BaseModel
from sqlalchemy import select

from .auth import current_user
from .core import UPLOADS, _centroid, to_ll
from .engine.constants import CATEGORIES, RISK_LABELS, TYPE_LABEL
from .engine.severity import dhash
from .repository import _aware, incidents, inspections, now, workflow_events

router = APIRouter(prefix="/api/ops", tags=["operations"])
STAFF = ("engineer", "commissioner")


def E():
    from .main import E as engine
    return engine()


def _iso(d: datetime | None) -> str | None:
    return d.isoformat() if d else None


# ---------------------------------------------------------------- departments
DEPARTMENTS = {
    "Roads": {"id": "dept-roads", "name": "Roads & Highways Department", "sla_hours": 48,
              "officers": ["R. Kulkarni (Exec. Engineer)", "S. Shetty (Asst. Engineer)", "M. Rao (Road Inspector)"]},
    "Drainage": {"id": "dept-drainage", "name": "Stormwater & Drainage Division", "sla_hours": 36,
                 "officers": ["V. Kamath (Drainage Engineer)", "K. Bhat (Field Supervisor)"]},
    "Water Supply": {"id": "dept-water", "name": "Municipal Water Supply Board", "sla_hours": 24,
                     "officers": ["N. Hegde (Water Works Eng.)", "D. Alva (Pipeline Inspector)"]},
    "Streetlights": {"id": "dept-electrical", "name": "Civic Electrical & Lighting Cell", "sla_hours": 36,
                     "officers": ["T. Pai (Electrical Engineer)", "G. Nayak (Line Technician)"]},
    "Public Safety": {"id": "dept-safety", "name": "Civic Safety & Traffic Coordination", "sla_hours": 12,
                      "officers": ["Inspector R. Menon", "L. Fernandes (Safety Officer)"]},
}
CATEGORY_OF = {"pothole": "Roads", "drain_blockage": "Drainage", "water_leak": "Water Supply",
               "streetlight_out": "Streetlights", "building_damage": "Public Safety"}
GRIEVANCE_STATUSES = ["Submitted", "Under Review", "Assigned", "In Progress", "Resolved", "Rejected"]
TASK_STATUSES = ["Detected", "Assigned", "In Progress", "Resolved"]
LIFECYCLE = ["Reported", "Verification", "Priority Assessment", "Team Assigned", "Response in Progress",
             "Resolved", "Verified Closure"]
PRIORITY_OF_CLASS = {0: "Low", 1: "Low", 2: "Medium", 3: "High", 4: "Critical"}


# ---------------------------------------------------------------- events
def _events(kind: str, ref: str | None = None) -> list[dict]:
    q = select(workflow_events).where(workflow_events.c.kind == kind)
    if ref:
        q = q.where(workflow_events.c.ref == ref)
    with E().repo.engine.connect() as c:
        rows = [dict(r._mapping) for r in c.execute(q.order_by(workflow_events.c.seq))]
    for r in rows:
        r["created_at"] = _aware(r["created_at"])
    return rows


def _by_ref(kind: str) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for ev in _events(kind):
        out.setdefault(ev["ref"], []).append(ev)
    return out


def _event_view(ev: dict) -> dict:
    return {"seq": ev["seq"], "status": ev["status"], "action": ev["action"], "actor": ev["actor"],
            "actor_role": ev["actor_role"], "department": ev["department"], "officer": ev["officer"],
            "team": ev["team"], "note": ev["note"] or "",
            "photo_url": f"/api/photos/{ev['photo_path']}" if ev.get("photo_path") else None,
            "data": ev.get("data"), "at": _iso(ev["created_at"])}


def _record(kind: str, ref: str, user: dict, action: str, status: str | None = None, **kw) -> dict:
    row = {"kind": kind, "ref": ref, "status": status, "action": action, "actor": user["name"],
           "actor_role": user["role"], "department": kw.get("department"), "officer": kw.get("officer"),
           "team": kw.get("team"), "note": (kw.get("note") or "")[:1000], "photo_path": kw.get("photo_path"),
           "data": kw.get("data"), "created_at": now()}
    with E().repo.engine.begin() as c:
        res = c.execute(workflow_events.insert().values(**row))
        row["seq"] = res.inserted_primary_key[0]
    return row


def _latest(evs: list[dict], field: str):
    for ev in reversed(evs):
        if ev.get(field):
            return ev[field]
    return None


async def _save_photo(photo: UploadFile | None, name: str) -> tuple[bytes | None, str | None]:
    if photo is None:
        return None, None
    data = await photo.read()
    if not data:
        return None, None
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(413, "Photo is larger than 8 MB")
    UPLOADS.mkdir(parents=True, exist_ok=True)
    path = f"{name}.jpg"
    (UPLOADS / path).write_bytes(data)
    return data, path


def _lonlat(a: dict) -> list[float]:
    return [round(v, 6) for v in to_ll(*_centroid(a["_geom"]))]


# ---------------------------------------------------------------- grievances
def _grievance(cid: str, evs: list[dict], full: bool = False) -> dict:
    e = E()
    s = e.snapshot
    c = s.case_info[cid]
    a = e.assets[c["asset_id"]]
    sc = s.scores[a["id"]]
    cat = CATEGORY_OF.get(c["category"], "Public Safety")
    dept = DEPARTMENTS[cat]
    status = _latest(evs, "status")
    if not status:
        status = "Resolved" if c["status"] == "closed" else "In Progress" if c["status"] == "scheduled" else (
            "Under Review" if c["n"] > 1 else "Submitted")
    officer = _latest(evs, "officer")
    # The department's SLA is the time to put a named officer on the grievance.
    deadline = c["first_at"] + timedelta(hours=dept["sla_hours"])
    assigned_at = next((ev["created_at"] for ev in evs if ev.get("officer")), None)
    resolved_at = next((ev["created_at"] for ev in reversed(evs) if ev["status"] == "Resolved"), None)
    closed = status in ("Resolved", "Rejected")
    overdue = not closed and assigned_at is None and now() > deadline
    # The after-repair photo is the first photo of proof that has been verified, never any other upload.
    after = next((ev for ev in reversed(evs) if (ev.get("data") or {}).get("proof_decision", {}).get("decision") == "approve"), None)
    proof_ids = [(ev.get("data") or {}).get("proof", {}).get("id") for ev in evs if "proof" in (ev.get("data") or {})]
    decided = {(ev.get("data") or {})["proof_decision"]["id"]: (ev.get("data") or {})["proof_decision"]["decision"]
               for ev in evs if "proof_decision" in (ev.get("data") or {})}
    last_proof = proof_ids[-1] if proof_ids else None
    proof_state = None if not last_proof else {"approve": "verified", "reject": "returned"}.get(decided.get(last_proof), "pending")
    reps = sorted((r for r in e.reports_for(a["id"]) if r["case_id"] == cid), key=lambda r: r["created_at"])
    first_photo = next((r for r in reps if r.get("photo_path")), None)
    g = {
        "id": cid, "title": f"{CATEGORIES[c['category']]['label']} at {e.asset_name(a)}",
        "category": cat, "server_category": c["category"], "department": dept["name"],
        "department_id": dept["id"], "sla_hours": dept["sla_hours"], "status": status,
        "priority": PRIORITY_OF_CLASS.get(sc.risk_class, "Medium"), "risk_label": RISK_LABELS[sc.risk_class],
        "index": sc.index, "rank": s.rank_of.get(a["id"]), "asset_id": a["id"], "asset_name": e.asset_name(a),
        "zone": a["zone"], "zone_name": e.zones[a["zone"]]["name"], "lonlat": _lonlat(a),
        "report_count": c["n"], "corroborating": c["n_strong"], "evidence": c["E"],
        "officer": officer, "created_at": _iso(c["first_at"]), "updated_at": _iso(max(
            [c["last_at"]] + [ev["created_at"] for ev in evs])),
        "deadline": _iso(deadline), "overdue": overdue, "assigned_at": _iso(assigned_at),
        "assigned_late": bool(assigned_at and assigned_at > deadline), "resolved_at": _iso(resolved_at), "photo_url": f"/api/photos/{first_photo['photo_path']}" if first_photo else None,
        "after_photo_url": f"/api/photos/{after['photo_path']}" if after and after.get("photo_path") else None,
        "proof_state": proof_state, "proof_id": last_proof,
        "escalated": a["id"] in s.escalated,
    }
    if full:
        history = [{"status": "Submitted", "action": f"First report {reps[0]['id']} received" if reps else "Case opened",
                    "actor": "Citizen", "actor_role": "citizen", "at": _iso(c["first_at"]), "note": ""}]
        for r in reps[1:]:
            history.append({"status": None, "action": f"Another report joined ({r['id']})", "actor": "Citizen",
                            "actor_role": "citizen", "at": _iso(r["created_at"]), "note": r.get("note") or ""})
        history += [_event_view(ev) for ev in evs]
        history.sort(key=lambda h: h["at"])
        trust = s.trust
        g.update({
            "officers": dept["officers"], "reason": s.reasons.get(a["id"]), "contributions": sc.contributions,
            "pof": sc.pof, "cof": sc.cof, "history": history,
            "reports": [{"id": r["id"], "at": _iso(r["created_at"]), "note": r.get("note") or "",
                         "severity": r["severity"], "trust": trust.get(r["id"], {}).get("trust"),
                         "photo_url": f"/api/photos/{r['photo_path']}" if r.get("photo_path") else None}
                        for r in reps],
            "inspections": [_inspection_view(i) for i in _inspections() if i["case_id"] == cid],
            "next_statuses": _next_grievance(status),
        })
        from .proofs import proofs_of
        g["proofs"] = proofs_of(cid, evs)
    return g


def _next_grievance(status: str) -> list[str]:
    order = {"Submitted": ["Under Review", "Rejected"], "Under Review": ["Assigned", "Rejected"],
             # In Progress -> Resolved happens only when someone verifies proof of the work (proofs.py).
             "Assigned": ["In Progress"], "In Progress": [], "Resolved": ["In Progress"],
             "Rejected": ["Under Review"]}
    return order.get(status, [])


def _all_grievances() -> list[dict]:
    s = E().snapshot
    evs = _by_ref("grievance")
    out = [_grievance(cid, evs.get(cid, [])) for cid in s.case_info]
    out.sort(key=lambda g: (g["status"] in ("Resolved", "Rejected"), -g["index"]))
    return out


@router.get("/departments")
def departments():
    return {"departments": [{"category": k, **v} for k, v in DEPARTMENTS.items()], "statuses": GRIEVANCE_STATUSES}


@router.get("/grievances")
def list_grievances(status: str | None = None, category: str | None = None, q: str | None = None,
                    limit: int = Query(60, ge=1, le=1000), offset: int = 0):
    gs = _all_grievances()
    counts = {st: 0 for st in GRIEVANCE_STATUSES}
    for g in gs:
        counts[g["status"]] = counts.get(g["status"], 0) + 1
    if status:
        gs = [g for g in gs if g["status"] == status]
    if category:
        gs = [g for g in gs if g["category"] == category]
    if q:
        ql = q.lower()
        gs = [g for g in gs if ql in g["id"].lower() or ql in g["title"].lower() or ql in g["zone_name"].lower()]
    return {"total": len(gs), "counts": counts, "overdue": sum(1 for g in gs if g["overdue"]),
            "items": gs[offset:offset + limit]}


@router.get("/grievances/analytics")
def grievance_analytics():
    e = E()
    gs = _all_grievances()
    by_cat = {k: {"category": k, "department": v["name"], "total": 0, "open": 0, "resolved": 0, "overdue": 0}
              for k, v in DEPARTMENTS.items()}
    for g in gs:
        b = by_cat[g["category"]]
        b["total"] += 1
        b["resolved"] += g["status"] == "Resolved"
        b["open"] += g["status"] not in ("Resolved", "Rejected")
        b["overdue"] += g["overdue"]
    status = {st: sum(1 for g in gs if g["status"] == st) for st in GRIEVANCE_STATUSES}
    def hours(a: str, b: str) -> float:
        return (datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds() / 3600

    resolved = [g for g in gs if g["resolved_at"]]
    assigned = [g for g in gs if g["assigned_at"]]
    to_assign = sorted(hours(g["created_at"], g["assigned_at"]) for g in assigned)
    to_resolve = sorted(hours(g["created_at"], g["resolved_at"]) for g in resolved)
    within = sum(1 for g in assigned if not g["assigned_late"])
    # Reports received per day over the last 14 days, from the stored reports themselves.
    today = now().date()
    days = [today - timedelta(days=i) for i in range(13, -1, -1)]
    per_day = {d: 0 for d in days}
    for r in e._reports:
        d = r["created_at"].date()
        if d in per_day:
            per_day[d] += 1
    zones: dict[str, dict] = {}
    for g in gs:
        z = zones.setdefault(g["zone"], {"zone": g["zone"], "name": g["zone_name"], "open": 0, "overdue": 0})
        z["open"] += g["status"] not in ("Resolved", "Rejected")
        z["overdue"] += g["overdue"]
    return {
        "total": len(gs), "by_category": list(by_cat.values()), "by_status": status,
        "open": sum(b["open"] for b in by_cat.values()), "overdue": sum(b["overdue"] for b in by_cat.values()),
        "resolved": len(resolved), "assigned": len(assigned), "assigned_within_sla": within,
        "sla_rate": round(within / len(assigned), 3) if assigned else None,
        "median_assign_hours": round(to_assign[len(to_assign) // 2], 1) if to_assign else None,
        "median_resolution_hours": round(to_resolve[len(to_resolve) // 2], 1) if to_resolve else None,
        "daily": [{"date": d.isoformat(), "reports": per_day[d]} for d in days],
        "zones": sorted(zones.values(), key=lambda z: -z["open"])[:8],
    }


def _case_or_404(cid: str) -> None:
    if cid not in E().snapshot.case_info:
        raise HTTPException(404, f"No grievance {cid}")


@router.get("/grievances/{cid}")
def get_grievance(cid: str):
    _case_or_404(cid)
    return _grievance(cid, _events("grievance", cid), full=True)


class StatusIn(BaseModel):
    status: str
    note: str = ""


def _sync_case(cid: str, status: str) -> None:
    """Resolving a grievance closes its case, so its evidence leaves the ranking; reopening restores it."""
    e = E()
    want = "closed" if status in ("Resolved", "Rejected") else "open"
    if e.snapshot.case_info[cid]["status"] != want:
        e.repo.set_case_status(cid, want)
        e.recompute()


@router.post("/grievances/{cid}/status")
def grievance_status(cid: str, b: StatusIn, authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    _case_or_404(cid)
    cur = _grievance(cid, _events("grievance", cid))["status"]
    if b.status not in _next_grievance(cur):
        raise HTTPException(409, f"A grievance that is {cur} cannot move to {b.status}.")
    if b.status in ("Rejected", "Resolved") and len(b.note.strip()) < 5:
        raise HTTPException(422, "Say why, in a few words.")
    _record("grievance", cid, u, f"Status changed to {b.status}", b.status, note=b.note)
    _sync_case(cid, b.status)
    return get_grievance(cid)


class AssignIn(BaseModel):
    officer: str
    note: str = ""


@router.post("/grievances/{cid}/assign")
def grievance_assign(cid: str, b: AssignIn, authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    _case_or_404(cid)
    g = _grievance(cid, _events("grievance", cid))
    dept = DEPARTMENTS[g["category"]]
    if b.officer not in dept["officers"]:
        raise HTTPException(422, f"{b.officer} is not an officer of {dept['name']}.")
    status = "Assigned" if g["status"] in ("Submitted", "Under Review") else None
    _record("grievance", cid, u, f"Assigned to {b.officer}", status, department=dept["name"], officer=b.officer,
            note=b.note)
    return get_grievance(cid)


@router.post("/reports")
async def submit_report(lat: float = Form(...), lon: float = Form(...), category: str = Form(...),
                        note: str = Form(""), gps_accuracy_m: float | None = Form(None),
                        photo: UploadFile | None = File(None), authorization: str | None = Header(None)):
    """A report from a signed-in person. The reporter is the account, not a value the browser chooses."""
    u = current_user(authorization)
    data = await photo.read() if photo is not None else None
    if data is not None and len(data) > 8 * 1024 * 1024:
        raise HTTPException(413, "Photo is larger than 8 MB")
    try:
        out = E().submit_report(lon=lon, lat=lat, category=category, accuracy_m=gps_accuracy_m, photo=data or None,
                                note=note, reporter=u["id"])
    except ValueError as ex:
        raise HTTPException(422, str(ex)) from ex
    if u["role"] != "citizen":
        _record("grievance", out["case_id"], u, f"Logged by staff ({out['report_id']})", None, note=note)
    return {**out, "grievance": _grievance(out["case_id"], _events("grievance", out["case_id"]))}


# ---------------------------------------------------------------- tasks (decision center)
@router.get("/tasks")
def tasks(limit: int = Query(30, ge=1, le=300)):
    e = E()
    s = e.snapshot
    evs = _by_ref("task")
    items = []
    for q in s.queue[:limit]:
        ev = evs.get(q["asset_id"], [])
        a = e.assets[q["asset_id"]]
        cat = CATEGORY_OF.get(next((k for k, v in CATEGORIES.items() if v["type"] == a["type"]), ""), "Public Safety")
        items.append({
            "asset_id": q["asset_id"], "name": q["name"], "type": q["type"], "type_label": TYPE_LABEL[q["type"]],
            "zone_name": q["zone_name"], "rank": q["rank"], "index": q["index"], "risk_class": q["risk_class"],
            "risk_label": RISK_LABELS[q["risk_class"]], "pof": q["pof"], "cof": q["cof"], "E": q["E"], "D": q["D"],
            "Q": q["Q"], "escalated": q["escalated"], "reason": q["reason_short"], "job": q["job"],
            "contributions": q["contributions"],
            "cost_inr": q["cost_inr"], "crew_days": q["crew_days"], "report_count": q["report_count"],
            "case_id": q["case_id"], "lonlat": q["lonlat"], "department": DEPARTMENTS[cat]["name"],
            "officers": DEPARTMENTS[cat]["officers"],
            "status": _latest(ev, "status") or "Detected", "officer": _latest(ev, "officer"),
            "history": [_event_view(x) for x in ev],
        })
    counts = {st: sum(1 for t in items if t["status"] == st) for st in TASK_STATUSES}
    return {"total": len(items), "queue_size": len(s.queue), "counts": counts, "items": items,
            "statuses": TASK_STATUSES}


class TaskIn(BaseModel):
    status: str
    officer: str | None = None
    note: str = ""


@router.post("/tasks/{aid}/status")
def task_status(aid: str, b: TaskIn, authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    if aid not in E().assets:
        raise HTTPException(404, f"No asset {aid}")
    if b.status not in TASK_STATUSES:
        raise HTTPException(422, f"Status must be one of {', '.join(TASK_STATUSES)}")
    cur = _latest(_events("task", aid), "status") or "Detected"
    if TASK_STATUSES.index(b.status) != TASK_STATUSES.index(cur) + 1:
        raise HTTPException(409, f"A task that is {cur} moves to {TASK_STATUSES[min(3, TASK_STATUSES.index(cur) + 1)]} next.")
    if b.status == "Assigned" and not b.officer:
        raise HTTPException(422, "Choose who will do the work.")
    _record("task", aid, u, f"Task moved to {b.status}" + (f", {b.officer}" if b.officer else ""), b.status,
            officer=b.officer, note=b.note)
    return {"ok": True, "status": b.status}


# ---------------------------------------------------------------- inspections
def _inspections() -> list[dict]:
    return E().repo.all(inspections, inspections.c.created_at)


def _inspection_view(i: dict) -> dict:
    return {**{k: v for k, v in i.items() if k not in ("photo_path", "created_at")},
            "photo_url": f"/api/photos/{i['photo_path']}" if i.get("photo_path") else None,
            "created_at": _iso(i["created_at"])}


def _quality(data: bytes) -> dict:
    """Is the photo good enough to judge? Sharpness from the variance of edges, exposure from mean brightness."""
    from PIL import Image, ImageFilter, ImageStat

    img = Image.open(io.BytesIO(data)).convert("L")
    w, h = img.size
    small = img.copy()
    small.thumbnail((640, 640))
    edges = small.filter(ImageFilter.FIND_EDGES)
    sharp = ImageStat.Stat(edges).var[0]
    bright = ImageStat.Stat(small).mean[0]
    issues = []
    if sharp < 120:
        issues.append("blurred")
    if bright < 45:
        issues.append("too dark")
    elif bright > 225:
        issues.append("overexposed")
    if min(w, h) < 320:
        issues.append("low resolution")
    return {"width": w, "height": h, "sharpness": round(sharp, 1), "brightness": round(bright, 1),
            "usable": not issues, "issues": issues}


@router.get("/inspections")
def list_inspections():
    rows = [_inspection_view(i) for i in reversed(_inspections())]
    return {"total": len(rows), "items": rows}


@router.post("/inspections")
async def inspect(photo: UploadFile = File(...), category: str = Form("pothole"), asset_id: str = Form(""),
                  case_id: str = Form(""), authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    e = E()
    if category not in CATEGORIES:
        raise HTTPException(422, f"Unknown category {category}")
    if asset_id and asset_id not in e.assets:
        raise HTTPException(404, f"No asset {asset_id}")
    if case_id:
        _case_or_404(case_id)
        asset_id = asset_id or e.snapshot.case_info[case_id]["asset_id"]
    iid = e.repo.next_id(inspections, "INS-")
    data, path = await _save_photo(photo, iid)
    if not data:
        raise HTTPException(422, "Choose a photo to inspect.")
    try:
        quality = _quality(data)
    except Exception as ex:  # not an image the server can read
        raise HTTPException(422, "That file is not a photo the server can read.") from ex
    sev, conf = e.model.predict(data, category)
    row = {"id": iid, "asset_id": asset_id or None, "case_id": case_id or None, "file_name": (photo.filename or "")[:200],
           "photo_path": path, "phash": dhash(data), "severity": round(sev, 2), "confidence": round(conf, 3),
           "model": e.model.name, "quality": {**quality, "category": category}, "actor": u["name"],
           "created_at": now()}
    e.repo.add(inspections, row)
    if case_id:
        _record("grievance", case_id, u, f"Field inspection {iid}: severity {sev:.1f} of 5", None,
                photo_path=path, data={"inspection": iid, "severity": round(sev, 2)})
    return _inspection_view(row)


# ---------------------------------------------------------------- emergencies
TEAMS = [
    {"id": "T-A", "name": "Rapid Structural Unit Alpha", "skills": ["Structural Damage", "Road Collapse"],
     "base": "Netravati Bridge Staging Yard", "lonlat": [74.8595, 12.8465], "crew": 8},
    {"id": "T-B", "name": "Stormwater & Flood Response B", "skills": ["Flooding", "Drainage Failure"],
     "base": "Pumpwell Depot", "lonlat": [74.8648, 12.8712], "crew": 10},
    {"id": "T-C", "name": "Pavement Emergency Crew C", "skills": ["Dangerous Pothole", "Road Collapse"],
     "base": "Hampankatta Central Yard", "lonlat": [74.8442, 12.8715], "crew": 6},
    {"id": "T-D", "name": "Heavy Bridge & Culvert Squad", "skills": ["Structural Damage", "Drainage Failure"],
     "base": "Kottara Chowki Hub", "lonlat": [74.8398, 12.9022], "crew": 7},
    {"id": "T-E", "name": "Traffic & Barricade Unit E", "skills": ["Road Blockage", "Dangerous Pothole", "Flooding"],
     "base": "Bejai Circle Outpost", "lonlat": [74.8452, 12.8862], "crew": 5},
]
TYPE_EMERGENCY = {"drain": "Drainage Failure", "road": "Dangerous Pothole", "building": "Structural Damage",
                  "water": "Flooding", "streetlight": "Road Blockage"}
EMERGENCY_TYPES = ["Flooding", "Drainage Failure", "Dangerous Pothole", "Road Collapse", "Structural Damage",
                   "Road Blockage"]
RESPONSE_HOURS = {"Critical": 2, "High": 6, "Moderate": 12}


def _km(a: list[float], b: list[float]) -> float:
    lat = math.radians((a[1] + b[1]) / 2)
    dx = (a[0] - b[0]) * 111.32 * math.cos(lat)
    dy = (a[1] - b[1]) * 110.57
    return math.hypot(dx, dy)


def _severity(score: float) -> str:
    return "Critical" if score >= 75 else "High" if score >= 50 else "Moderate"


def _incident_score(safety: int, importance: int, access: int, people: int) -> tuple[int, list[dict]]:
    parts = [
        {"factor": "Danger to life", "value": safety, "weight": 0.35, "points": 35 * safety / 5},
        {"factor": "Importance of the asset", "value": importance, "weight": 0.25, "points": 25 * importance / 5},
        {"factor": "Access blocked", "value": access, "weight": 0.15, "points": 15 * access / 5},
        {"factor": "People affected", "value": people, "weight": 0.25,
         "points": 25 * min(1.0, math.log10(1 + max(0, people)) / 4)},
    ]
    for p in parts:
        p["points"] = round(p["points"], 1)
    return int(round(sum(p["points"] for p in parts))), parts


def _derived_emergencies() -> list[dict]:
    """Assets the forecast escalated that are already High risk or worse: these need a response, not a queue slot."""
    e = E()
    s = e.snapshot
    if not s.rain["active"]:
        return []
    opened = e.repo.get("emergency_opened", {}) or {}
    out, fresh = [], False
    for q in s.queue:
        if not q["escalated"] or q["risk_class"] < 3:
            continue
        a = e.assets[q["asset_id"]]
        zr = s.rain["zones"][a["zone"]]
        mm = max((d["mm"] for d in zr["days"]), default=0)
        eid = f"EM-{a['id']}"
        if eid not in opened:
            opened[eid] = now().isoformat()
            fresh = True
        people = int(a.get("population_served") or 0)
        score = int(round(min(100, q["index"] * 0.7 + 30 * min(1.0, mm / 80))))
        parts = [{"factor": "Priority index", "value": q["index"], "weight": 0.7, "points": round(q["index"] * 0.7, 1)},
                 {"factor": "Forecast rain (mm)", "value": mm, "weight": 0.3,
                  "points": round(30 * min(1.0, mm / 80), 1)}]
        out.append({"id": eid, "source": "forecast", "title": f"{TYPE_EMERGENCY[a['type']]} risk: {q['name']}",
                    "type": TYPE_EMERGENCY[a["type"]], "asset_id": a["id"], "location": q["name"],
                    "zone_name": q["zone_name"], "lonlat": q["lonlat"], "affected_people": people,
                    "description": q["reason_short"], "score": score, "breakdown": parts,
                    "created_at": opened[eid], "rain_mm": mm})
        if len(out) >= 12:
            break
    if fresh:
        e.repo.set("emergency_opened", opened)
    return out


def _registered() -> list[dict]:
    e = E()
    out = []
    for r in e.repo.all(incidents, incidents.c.created_at):
        score, parts = _incident_score(r["safety"], r["importance"], r["access"], r["affected_people"] or 0)
        out.append({"id": r["id"], "source": "registered", "title": r["title"], "type": r["type"],
                    "asset_id": r["asset_id"], "location": r["location"],
                    "zone_name": e.zones[r["zone"]]["name"] if r["zone"] in e.zones else "",
                    "lonlat": [r["lon"], r["lat"]], "affected_people": r["affected_people"] or 0,
                    "description": r["description"] or "", "score": score, "breakdown": parts,
                    "created_at": _iso(r["created_at"]), "reported_by": r["actor"]})
    return out


def _emergencies() -> tuple[list[dict], list[dict]]:
    evs = _by_ref("incident")
    items = _derived_emergencies() + _registered()
    busy: dict[str, str] = {}
    t_now = now()
    for it in items:
        ev = evs.get(it["id"], [])
        it["status"] = _latest(ev, "status") or "Reported"
        it["team"] = _latest(ev, "team")
        it["severity"] = _severity(it["score"])
        created = datetime.fromisoformat(it["created_at"])
        due = created + timedelta(hours=RESPONSE_HOURS[it["severity"]])
        it["respond_by"] = due.isoformat()
        closed = it["status"] in ("Resolved", "Verified Closure")
        late_h = (t_now - due).total_seconds() / 3600
        it["escalation"] = 0 if closed or late_h <= 0 else 1 if late_h < 2 else 2 if late_h < 6 else 3
        it["history"] = [_event_view(x) for x in ev]
        it["next_status"] = LIFECYCLE[LIFECYCLE.index(it["status"]) + 1] if it["status"] != LIFECYCLE[-1] else None
        if it["team"] and not closed:
            busy[it["team"]] = it["id"]
    teams = [{**t, "busy_with": busy.get(t["id"])} for t in TEAMS]
    for it in items:
        if it["team"]:
            it["recommended"] = None
            continue
        free = [t for t in teams if not t["busy_with"]]
        ranked = sorted(free, key=lambda t: (it["type"] not in t["skills"], _km(t["lonlat"], it["lonlat"])))
        it["recommended"] = ({"team_id": ranked[0]["id"], "name": ranked[0]["name"],
                              "km": round(_km(ranked[0]["lonlat"], it["lonlat"]), 1),
                              "skill_match": it["type"] in ranked[0]["skills"]} if ranked else None)
    items.sort(key=lambda it: (it["status"] in ("Resolved", "Verified Closure"), -it["score"]))
    return items, teams


@router.get("/emergencies")
def list_emergencies():
    items, teams = _emergencies()
    notes = []
    for it in items:
        if it["escalation"] >= 1:
            notes.append({"id": f"late-{it['id']}", "level": "warn",
                          "text": f"{it['id']} is past its {RESPONSE_HOURS[it['severity']]} h response time (escalation level {it['escalation']})."})
        elif it["severity"] == "Critical" and not it["team"]:
            notes.append({"id": f"unassigned-{it['id']}", "level": "info",
                          "text": f"{it['id']} is Critical and has no team yet."})
    s = E().snapshot
    return {"items": items, "teams": teams, "notifications": notes, "lifecycle": LIFECYCLE,
            "types": EMERGENCY_TYPES, "response_hours": RESPONSE_HOURS,
            "rain": {"active": s.rain["active"], "max_mm": s.rain["max_mm"], "max_day": s.rain["max_day"],
                     "source": s.rain["source"]}}


class IncidentIn(BaseModel):
    title: str
    type: str
    location: str
    lon: float
    lat: float
    description: str = ""
    affected_people: int = 0
    safety: int = 3
    importance: int = 3
    access: int = 3


@router.post("/emergencies")
def register_emergency(b: IncidentIn, authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    e = E()
    if b.type not in EMERGENCY_TYPES:
        raise HTTPException(422, f"Type must be one of {', '.join(EMERGENCY_TYPES)}")
    if len(b.title.strip()) < 4 or len(b.location.strip()) < 2:
        raise HTTPException(422, "Give the incident a title and a location.")
    for v in (b.safety, b.importance, b.access):
        if not 1 <= v <= 5:
            raise HTTPException(422, "Ratings run from 1 to 5.")
    from shapely.geometry import Point
    from .core import to_m
    zone = e.zone_of(Point(*to_m(b.lon, b.lat)))
    if zone is None:
        raise HTTPException(422, "That location is outside the demo zones.")
    iid = e.repo.next_id(incidents, "EM-R", 3)
    e.repo.add(incidents, {"id": iid, "title": b.title.strip()[:200], "type": b.type, "severity": None,
                           "location": b.location.strip()[:200], "zone": zone, "lon": b.lon, "lat": b.lat,
                           "description": b.description[:1000], "affected_people": max(0, b.affected_people),
                           "safety": b.safety, "importance": b.importance, "access": b.access, "asset_id": None,
                           "actor": u["name"], "created_at": now()})
    _record("incident", iid, u, "Emergency registered", "Reported")
    return next(it for it in _emergencies()[0] if it["id"] == iid)


def _incident_or_404(iid: str) -> dict:
    items, teams = _emergencies()
    it = next((x for x in items if x["id"] == iid), None)
    if not it:
        raise HTTPException(404, f"No emergency {iid}")
    return {"item": it, "teams": teams}


class AssignTeamIn(BaseModel):
    team_id: str


@router.post("/emergencies/{iid}/assign")
def assign_team(iid: str, b: AssignTeamIn, authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    got = _incident_or_404(iid)
    it, team = got["item"], next((t for t in got["teams"] if t["id"] == b.team_id), None)
    if not team:
        raise HTTPException(404, f"No team {b.team_id}")
    if team["busy_with"] and team["busy_with"] != iid:
        raise HTTPException(409, f"{team['name']} is on {team['busy_with']}.")
    if it["status"] in ("Resolved", "Verified Closure"):
        raise HTTPException(409, "This emergency is closed.")
    status = "Team Assigned" if LIFECYCLE.index(it["status"]) < LIFECYCLE.index("Team Assigned") else None
    _record("incident", iid, u, f"{team['name']} dispatched", status, team=team["id"])
    return _incident_or_404(iid)["item"]


class AdvanceIn(BaseModel):
    status: str
    note: str = ""


@router.post("/emergencies/{iid}/advance")
def advance(iid: str, b: AdvanceIn, authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    it = _incident_or_404(iid)["item"]
    if b.status != it["next_status"]:
        raise HTTPException(409, f"{iid} is at {it['status']}; the next step is {it['next_status']}.")
    if b.status in ("Response in Progress", "Resolved") and not it["team"]:
        raise HTTPException(409, "Dispatch a team first.")
    if b.status == "Verified Closure" and u["role"] != "commissioner":
        raise HTTPException(403, "Closure is verified by the commissioner.")
    _record("incident", iid, u, f"Moved to {b.status}", b.status, note=b.note)
    return _incident_or_404(iid)["item"]


# ---------------------------------------------------------------- citizen
@router.get("/citizen/reports")
def my_reports(authorization: str | None = Header(None)):
    u = current_user(authorization, ("citizen",))
    e = E()
    mine = [r for r in e._reports if r["reporter"] == u["id"]]
    evs = _by_ref("grievance")
    cases: dict[str, dict] = {}
    for r in sorted(mine, key=lambda r: r["created_at"], reverse=True):
        if r["case_id"] not in e.snapshot.case_info:
            continue
        g = cases.get(r["case_id"])
        if not g:
            g = _grievance(r["case_id"], evs.get(r["case_id"], []))
            g["my_reports"] = []
            g["timeline"] = [_event_view(x) for x in evs.get(r["case_id"], [])]
            cases[r["case_id"]] = g
        g["my_reports"].append({"id": r["id"], "at": _iso(r["created_at"]), "note": r.get("note") or "",
                                "photo_url": f"/api/photos/{r['photo_path']}" if r.get("photo_path") else None})
    items = list(cases.values())
    notes = sorted(({"case_id": g["id"], "text": f"{g['id']}: {t['action']}", "at": t["at"]}
                    for g in items for t in g["timeline"]), key=lambda n: n["at"], reverse=True)[:12]
    return {"user": {"id": u["id"], "name": u["name"]}, "total": len(items),
            "open": sum(1 for g in items if g["status"] not in ("Resolved", "Rejected")),
            "resolved": sum(1 for g in items if g["status"] == "Resolved"), "items": items, "notifications": notes}


# ---------------------------------------------------------------- seeded history
def seed_history() -> int:
    """The seeded cases arrive with no handling history, which would make every one of them look ignored.
    Give them a plausible, repeatable one: most were reviewed and assigned inside the SLA, some late, a few
    not yet. Seeded events are marked {"seeded": true} so the screens can say so. Cases stay open: this
    history never changes the ranking."""
    import hashlib

    e = E()
    s = e.snapshot
    if _events("grievance") or _events("task"):
        return 0
    rows = []
    t_now = now()
    for cid, c in s.case_info.items():
        if not c["open"]:
            continue
        h = int(hashlib.sha256(cid.encode()).hexdigest()[:8], 16)
        dept = DEPARTMENTS[CATEGORY_OF.get(c["category"], "Public Safety")]
        sla = dept["sla_hours"]
        age = (t_now - c["first_at"]).total_seconds() / 3600
        roll = h % 100
        review_at = c["first_at"] + timedelta(hours=2 + h % 7)
        if review_at > t_now or roll >= 94:   # a few are still waiting for a first look
            continue
        def ev(status, action, at, **kw):
            rows.append({"kind": "grievance", "ref": cid, "status": status, "action": action,
                         "actor": kw.pop("actor", "R. Kulkarni"), "actor_role": "engineer", "department": dept["name"],
                         "officer": kw.get("officer"), "team": None, "note": "", "photo_path": None,
                         "data": {"seeded": True}, "created_at": at})
        ev("Under Review", "Status changed to Under Review", review_at)
        if roll < 12:          # not yet assigned
            continue
        late = roll < 22
        assign_h = sla * (1.2 + (h >> 8) % 50 / 100) if late else sla * (0.2 + (h >> 8) % 60 / 100)
        assign_at = c["first_at"] + timedelta(hours=assign_h)
        if assign_at > t_now:
            continue
        officer = dept["officers"][h % len(dept["officers"])]
        ev("Assigned", f"Assigned to {officer}", assign_at, officer=officer)
        if age > sla * 3 and roll % 3 == 0:
            ev("In Progress", "Status changed to In Progress", assign_at + timedelta(hours=12 + h % 24))
    with e.repo.engine.begin() as conn:
        if rows:
            conn.execute(workflow_events.insert(), sorted(rows, key=lambda r: r["created_at"]))
    return len(rows)
