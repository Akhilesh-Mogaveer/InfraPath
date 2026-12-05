"""Proof of work: how a grievance gets closed.

An officer attaches proof that the work is done: up to six files, photos and documents such as a measurement
sheet, with a note of what was done. The server checks every photo as it arrives and keeps the results with
the proof:
  - is it good enough to judge (sharpness, exposure, size);
  - is it the complaint's own photo, or an earlier proof, sent again (difference hash);
  - when the camera recorded them, was it taken after the officer was named, and near the asset.
A different member of staff then verifies it. Approving closes the grievance (its evidence leaves the ranking);
sending it back keeps the work in progress and records why. Nobody can verify proof they submitted.

Like every other action, submissions and decisions are appended to workflow_events; nothing is overwritten.
"""
from __future__ import annotations

import io
import math
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, File, Form, Header, HTTPException, Query, UploadFile
from pydantic import BaseModel

from .auth import current_user
from .core import UPLOADS
from .engine.severity import dhash
from .ops import (E, STAFF, _by_ref, _case_or_404, _events, _grievance, _iso, _quality, _record, _sync_case,
                  get_grievance)
from .repository import now

router = APIRouter(prefix="/api/ops", tags=["proof of work"])

MAX_FILES = 6
MAX_BYTES = 8 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
SAME_PHOTO_BITS = 6          # difference-hash distance at or under which two photos are the same picture
NEAR_ASSET_M = 300           # camera location further than this from the asset is flagged
IST = timezone(timedelta(hours=5, minutes=30))


def _hamming(a: str, b: str) -> int:
    return bin(int(a, 16) ^ int(b, 16)).count("1")


def _metres(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    k = math.pi / 180
    x = (lon2 - lon1) * k * math.cos((lat1 + lat2) / 2 * k)
    y = (lat2 - lat1) * k
    return 6_371_000 * math.hypot(x, y)


def _exif(data: bytes) -> dict:
    """Camera time and location, when the file carries them."""
    from PIL import Image

    out: dict = {}
    try:
        ex = Image.open(io.BytesIO(data)).getexif()
        sub = ex.get_ifd(0x8769)
        raw = sub.get(36867) or ex.get(306)
        if raw:
            out["taken_at"] = datetime.strptime(str(raw).strip("\x00"), "%Y:%m:%d %H:%M:%S").replace(tzinfo=IST)
        gps = ex.get_ifd(0x8825)
        if gps and 2 in gps and 4 in gps:
            def deg(v):
                d, m, s = (float(x) for x in v)
                return d + m / 60 + s / 3600
            lat, lon = deg(gps[2]), deg(gps[4])
            if gps.get(1) == "S":
                lat = -lat
            if gps.get(3) == "W":
                lon = -lon
            out["lonlat"] = [round(lon, 6), round(lat, 6)]
    except Exception:  # noqa: BLE001 - a file without readable EXIF simply has none
        pass
    return out


def _check_photo(data: bytes, g: dict, known: list[tuple[str, str]], assigned_at: datetime | None) -> dict:
    """Every check on one photo. Each has a result of pass, warn or fail and a plain sentence."""
    checks = []
    q = _quality(data)
    checks.append({"id": "quality", "result": "pass" if q["usable"] else "warn",
                   "text": "Sharp, well lit and large enough to judge." if q["usable"]
                   else f"Hard to judge: {', '.join(q['issues'])}."})
    h = dhash(data)
    same = next((src for src, kh in known if h and kh and _hamming(h, kh) <= SAME_PHOTO_BITS), None)
    checks.append({"id": "fresh", "result": "fail" if same else "pass",
                   "text": f"This is the same picture as {same}." if same
                   else "A new picture, not the complaint photo or an earlier proof sent again."})
    ex = _exif(data)
    if "taken_at" in ex:
        t = ex["taken_at"]
        late = assigned_at is None or t >= assigned_at - timedelta(hours=1)
        future = t > now() + timedelta(minutes=10)
        checks.append({"id": "time", "result": "fail" if future or not late else "pass",
                       "text": f"Taken {t.strftime('%d %b %Y, %H:%M')} IST"
                               + (", which is in the future." if future else
                                  ", after the officer was named." if late else ", before the officer was named.")})
    else:
        checks.append({"id": "time", "result": "warn", "text": "The file does not say when it was taken."})
    if "lonlat" in ex:
        d = _metres(*ex["lonlat"], *g["lonlat"])
        checks.append({"id": "place", "result": "pass" if d <= NEAR_ASSET_M else "fail",
                       "text": f"Taken {d:,.0f} m from {g['asset_id']}" + ("." if d <= NEAR_ASSET_M else ", too far away to be this job.")})
    else:
        checks.append({"id": "place", "result": "warn", "text": "The file does not say where it was taken."})
    return {"hash": h, "checks": checks, "quality": q,
            "taken_at": _iso(ex.get("taken_at")), "lonlat": ex.get("lonlat")}


def _proof_events(evs: list[dict]) -> dict[str, dict]:
    """Proofs on one grievance, each with its decision if it has one, in the order they were submitted."""
    out: dict[str, dict] = {}
    for ev in evs:
        d = ev.get("data") or {}
        if "proof" in d:
            out[d["proof"]["id"]] = {"ev": ev, "decision": None}
        elif "proof_decision" in d and d["proof_decision"]["id"] in out:
            out[d["proof_decision"]["id"]]["decision"] = ev
    return out


def proof_view(cid: str, pid: str, p: dict, g: dict | None = None, public: bool = False) -> dict:
    ev, dec = p["ev"], p["decision"]
    d = ev["data"]["proof"]
    state = "pending" if not dec else dec["data"]["proof_decision"]["decision"]
    state = {"approve": "verified", "reject": "returned"}.get(state, state)
    files = [{"name": f["name"], "kind": f["kind"], "url": f"/api/photos/{f['path']}", "size": f["size"],
              **({} if public else {"checks": f.get("checks", []), "taken_at": f.get("taken_at"), "lonlat": f.get("lonlat")})}
             for f in d["files"]]
    v = {"id": pid, "case_id": cid, "state": state, "note": ev["note"] or "", "submitted_by": ev["actor"],
         "submitted_at": _iso(ev["created_at"]), "files": files,
         "decided_by": dec["actor"] if dec else None, "decided_at": _iso(dec["created_at"]) if dec else None,
         "decision_note": (dec["note"] or "") if dec else ""}
    if not public:
        results = [c["result"] for f in d["files"] for c in f.get("checks", [])]
        v["summary"] = {r: results.count(r) for r in ("pass", "warn", "fail")}
        v["submitted_by_id"] = d.get("by")
    if g:
        v.update({"title": g["title"], "asset_id": g["asset_id"], "asset_name": g["asset_name"],
                  "zone_name": g["zone_name"], "department": g["department"], "officer": g["officer"],
                  "status": g["status"], "lonlat": g["lonlat"]})
    return v


def proofs_of(cid: str, evs: list[dict], public: bool = False) -> list[dict]:
    return [proof_view(cid, pid, p, public=public) for pid, p in _proof_events(evs).items()]


@router.post("/grievances/{cid}/proof")
async def submit_proof(cid: str, files: list[UploadFile] = File(...), note: str = Form(""),
                       authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    _case_or_404(cid)
    evs = _events("grievance", cid)
    g = _grievance(cid, evs)
    if g["status"] != "In Progress":
        raise HTTPException(409, f"Proof of work is for work in progress; this grievance is {g['status']}.")
    if any(p["decision"] is None for p in _proof_events(evs).values()):
        raise HTTPException(409, "Proof for this grievance is already waiting to be verified.")
    if len(note.strip()) < 10:
        raise HTTPException(422, "Say what was done, in at least 10 characters.")
    files = [f for f in files if f.filename]
    if not files:
        raise HTTPException(422, "Attach at least one photo of the finished work.")
    if len(files) > MAX_FILES:
        raise HTTPException(422, f"Attach at most {MAX_FILES} files.")

    uploads = []
    for f in files:
        data = await f.read()
        if len(data) > MAX_BYTES:
            raise HTTPException(413, f"{f.filename} is larger than 8 MB.")
        uploads.append(((f.filename or "file")[:120], data, (f.content_type or "").lower()))
    pid, saved = store_proof_files(cid, g, evs, uploads)
    _record("grievance", cid, u, f"Proof of work submitted ({pid})", None, note=note.strip(),
            photo_path=next(s["path"] for s in saved if s["kind"] == "photo"),
            data={"proof": {"id": pid, "by": u["id"], "files": saved}})
    return get_grievance(cid)


def store_proof_files(cid: str, g: dict, evs: list[dict], uploads: list[tuple[str, bytes, str]]) -> tuple[str, list[dict]]:
    """Check and store the files of a new proof: (name, bytes, content type) each. Returns the proof id and the
    stored files with each photo's checks. Raises 422 if there is no photo or a file is neither photo nor PDF."""
    e = E()
    known = [(r["id"], r.get("phash")) for r in e.reports_for(g["asset_id"]) if r["case_id"] == cid and r.get("phash")]
    for p in _proof_events(evs).values():
        known += [(p["ev"]["data"]["proof"]["id"], f.get("hash")) for f in p["ev"]["data"]["proof"]["files"] if f.get("hash")]
    assigned_at = next((ev["created_at"] for ev in evs if ev.get("officer")), None)

    pid = f"PF-{cid}-{sum(1 for _ in _proof_events(evs)) + 1}"
    saved, photos = [], 0
    UPLOADS.mkdir(parents=True, exist_ok=True)
    for i, (name, data, ctype) in enumerate(uploads, 1):
        if data[:4] == b"%PDF":
            kind, ext, extra = "document", "pdf", {}
        elif ctype in IMAGE_TYPES:
            try:
                extra = _check_photo(data, g, known, assigned_at)
            except Exception as ex:  # noqa: BLE001
                raise HTTPException(422, f"{name} is not a photo the server can read.") from ex
            if extra["hash"]:
                known.append((f"{pid} photo {i}", extra["hash"]))
            kind, ext = "photo", IMAGE_TYPES[ctype]
            photos += 1
        else:
            raise HTTPException(422, f"{name}: attach photos (JPEG, PNG, WebP) or PDF documents.")
        path = f"{pid}-{i}.{ext}"
        (UPLOADS / path).write_bytes(data)
        saved.append({"name": name, "path": path, "kind": kind, "size": len(data), **extra})
    if not photos:
        raise HTTPException(422, "Attach at least one photo of the finished work, not only documents.")
    return pid, saved


class DecisionIn(BaseModel):
    decision: str
    note: str = ""


def _find(pid: str) -> tuple[str, dict, list[dict]]:
    cid = pid.removeprefix("PF-").rsplit("-", 1)[0]
    if not pid.startswith("PF-") or cid not in E().snapshot.case_info:
        raise HTTPException(404, f"No proof {pid}")
    evs = _events("grievance", cid)
    p = _proof_events(evs).get(pid)
    if not p:
        raise HTTPException(404, f"No proof {pid}")
    return cid, p, evs


@router.post("/proofs/{pid}/decision")
def decide(pid: str, b: DecisionIn, authorization: str | None = Header(None)):
    u = current_user(authorization, STAFF)
    cid, p, evs = _find(pid)
    if p["decision"] is not None:
        raise HTTPException(409, f"{pid} has already been decided.")
    if p["ev"]["data"]["proof"].get("by") == u["id"]:
        raise HTTPException(403, "Someone else must verify proof you submitted.")
    if b.decision not in ("approve", "reject"):
        raise HTTPException(422, "Decide approve or reject.")
    if b.decision == "reject" and len(b.note.strip()) < 5:
        raise HTTPException(422, "Say what is missing, so the officer can put it right.")
    if b.decision == "approve":
        _record("grievance", cid, u, f"Proof {pid} verified", "Resolved", note=b.note.strip(),
                photo_path=p["ev"].get("photo_path"), data={"proof_decision": {"id": pid, "decision": "approve"}})
        _sync_case(cid, "Resolved")
    else:
        _record("grievance", cid, u, f"Proof {pid} sent back", None, note=b.note.strip(),
                data={"proof_decision": {"id": pid, "decision": "reject"}})
    return get_proof(pid)


@router.get("/proofs/{pid}")
def get_proof(pid: str):
    cid, p, evs = _find(pid)
    g = _grievance(cid, evs, full=True)
    v = proof_view(cid, pid, p, g)
    v["before"] = [{"id": r["id"], "url": r["photo_url"], "at": r["at"]} for r in g["reports"] if r["photo_url"]]
    v["before"] += [{"id": i["id"], "url": i["photo_url"], "at": i["at"]} for i in g["inspections"] if i.get("photo_url")]
    v["assigned_at"] = g["assigned_at"]
    v["history"] = [p for p in proofs_of(cid, evs) if p["id"] != pid]
    return v


@router.get("/proofs")
def list_proofs(state: str = Query("pending", pattern="^(pending|verified|returned|all)$")):
    evs = _by_ref("grievance")
    items, counts = [], {"pending": 0, "verified": 0, "returned": 0}
    for cid, cev in evs.items():
        ps = _proof_events(cev)
        if not ps or cid not in E().snapshot.case_info:
            continue
        g = _grievance(cid, cev)
        for pid, p in ps.items():
            v = proof_view(cid, pid, p, g)
            counts[v["state"]] += 1
            if state in ("all", v["state"]):
                items.append(v)
    items.sort(key=lambda v: v["submitted_at"], reverse=state != "pending")
    return {"counts": counts, "items": items}
