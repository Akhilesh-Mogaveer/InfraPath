"""Demo material for proof of work and the guided demo.

seed_proofs() gives Work verification something to show from the start: four grievances that are being
repaired, each with proof of the finished work, chosen and dated the same way on every reset.
  - two proofs waiting, whose photos carry camera time and place, so every check passes;
  - one proof waiting with a problem the checks catch: its second photo is the first one sent again;
  - one grievance whose first proof was sent back and whose second proof was verified, so it is fixed.
Every seeded event is marked {"seeded": true}, and the screens label it as demo history.

The guided demo (the Demo mode button) uses the real endpoints with the demo accounts. This module only gives
it a place to report a new pothole (/api/demo/tour/spot) and photos of a finished repair (/api/demo/photos/…).
The photos are made by data/scripts/make_demo_photos.py.
"""
from __future__ import annotations

import hashlib
import io
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from .core import ROOT
from .ops import DEPARTMENTS, CATEGORY_OF, E, _by_ref, _events, _grievance, _sync_case
from .proofs import IST, _proof_events, store_proof_files
from .repository import now, workflow_events

router = APIRouter(prefix="/api/demo", tags=["demo"])
DEMO_DIR = ROOT / "data" / "demo"
SEED_PHOTOS = [f"after-patch-{i}.jpg" for i in range(1, 7)]   # 7 and 8 are kept for the guided demo
REVIEWER = {"name": "Commissioner Office", "role": "commissioner"}


def demo_photo(name: str) -> bytes:
    p = DEMO_DIR / name
    if not p.is_file() or p.parent != DEMO_DIR:
        raise HTTPException(404, f"No demo photo {name}")
    return p.read_bytes()


def stamp(data: bytes, when: datetime, lonlat: list[float]) -> bytes:
    """The photo as a phone camera saves it: with the time and place it was taken."""
    from PIL import Image

    im = Image.open(io.BytesIO(data))
    ex = im.getexif()
    ex[306] = when.astimezone(IST).strftime("%Y:%m:%d %H:%M:%S")
    sub = ex.get_ifd(0x8769)
    sub[36867] = ex[306]

    def dms(v: float):
        v = abs(v)
        d = int(v)
        m = int((v - d) * 60)
        s = round(((v - d) * 60 - m) * 60, 2)
        return (d, m, s)

    gps = ex.get_ifd(0x8825)
    lon, lat = lonlat
    gps.update({1: "N" if lat >= 0 else "S", 2: dms(lat), 3: "E" if lon >= 0 else "W", 4: dms(lon)})
    out = io.BytesIO()
    im.save(out, "JPEG", quality=88, exif=ex)
    return out.getvalue()


# ---------------------------------------------------------------- seeded proofs
def _row(cid: str, actor: str, role: str, action: str, status: str | None, at: datetime, data: dict, note: str = "",
         photo_path: str | None = None, department: str | None = None) -> dict:
    return {"kind": "grievance", "ref": cid, "status": status, "action": action, "actor": actor, "actor_role": role,
            "department": department, "officer": None, "team": None, "note": note, "photo_path": photo_path,
            "data": {**data, "seeded": True}, "created_at": at}


def _insert(row: dict) -> None:
    with E().repo.engine.begin() as c:
        c.execute(workflow_events.insert().values(**row))


def seed_proofs(rank: bool = True) -> int:
    """Seed four grievances with proof of work, unless any proof exists already. Returns how many proofs.
    The verified one closes its case; with rank=False the caller ranks again afterwards (see Engine.reset)."""
    by_case = _by_ref("grievance")
    if any(_proof_events(evs) for evs in by_case.values()):
        return 0
    e = E()
    working = []
    for cid, evs in by_case.items():
        if cid not in e.snapshot.case_info:
            continue
        g = _grievance(cid, evs)
        if g["status"] == "In Progress" and g["officer"]:
            started = next(ev["created_at"] for ev in reversed(evs) if ev["status"] == "In Progress")
            working.append((g["category"] != "Roads", cid, g, evs, started))
    if len(working) < 4:
        return 0
    working.sort(key=lambda w: (w[0], w[1]))          # road jobs first: the demo photos are road patches
    picked = working[:4]
    t_now = now()
    made = 0

    def at(started: datetime, hours_ago: float) -> datetime:
        return max(started + timedelta(hours=2), t_now - timedelta(hours=hours_ago))

    for n, (_, cid, g, evs, started) in enumerate(picked):
        officer = g["officer"].split(" (")[0]
        lonlat = g["lonlat"]
        when = at(started, 3 + 7 * n)
        h = int(hashlib.sha256(cid.encode()).hexdigest()[:6], 16)
        photos = SEED_PHOTOS[(2 * n) % 6:(2 * n) % 6 + 2] or SEED_PHOTOS[:2]
        if n == 2:      # the second photo is the first one sent again: the duplicate check catches it
            first = stamp(demo_photo(photos[0]), when - timedelta(minutes=20), lonlat)
            uploads = [("after-1.jpg", first, "image/jpeg"), ("after-2.jpg", first[:-2] + b"\xff\xd9", "image/jpeg")]
            note = "Patched the pothole and rolled it; photos of the finished surface."
        else:
            uploads = [(f"after-{i + 1}.jpg", stamp(demo_photo(p), when - timedelta(minutes=35 - 15 * i), lonlat), "image/jpeg")
                       for i, p in enumerate(photos)]
            note = ["Saw-cut the broken area, laid and compacted hot-mix, sealed the joint. Area 4.2 m².",
                    "Cleared loose material, filled and compacted 2 potholes, edges sealed. Open to traffic.",
                    "", "Patched 6.5 m² with hot-mix and sealed the joint."][n] or note
        if n == 3:      # sent back once, then verified
            when2 = t_now - timedelta(hours=6 + h % 4)
            when = max(started + timedelta(hours=2), when2 - timedelta(hours=22))
            uploads = [(u[0], stamp(demo_photo(photos[0]), when - timedelta(minutes=25), lonlat), u[2]) for u in uploads]
            pid, saved = store_proof_files(cid, g, evs, uploads[:1])
            _insert(_row(cid, officer, "engineer", f"Proof of work submitted ({pid})", None, when,
                         {"proof": {"id": pid, "by": f"seed-{cid}", "files": saved}},
                         note="Patched the pothole.", photo_path=saved[0]["path"], department=g["department"]))
            _insert(_row(cid, REVIEWER["name"], REVIEWER["role"], f"Proof {pid} sent back", None, when + timedelta(hours=3),
                         {"proof_decision": {"id": pid, "decision": "reject"}},
                         note="One close photo is not enough: send one that shows the whole patch and the road edge."))
            made += 1
            evs = _events("grievance", cid)
            uploads = [(f"after-{i + 1}.jpg", stamp(demo_photo(p), when2 - timedelta(minutes=30 - 10 * i), lonlat), "image/jpeg")
                       for i, p in enumerate(SEED_PHOTOS[4:6])]
            pid, saved = store_proof_files(cid, g, evs, uploads)
            _insert(_row(cid, officer, "engineer", f"Proof of work submitted ({pid})", None, when2,
                         {"proof": {"id": pid, "by": f"seed-{cid}", "files": saved}}, note=note,
                         photo_path=saved[0]["path"], department=g["department"]))
            _insert(_row(cid, REVIEWER["name"], REVIEWER["role"], f"Proof {pid} verified", "Resolved",
                         min(when2 + timedelta(hours=4), t_now - timedelta(minutes=30)),
                         {"proof_decision": {"id": pid, "decision": "approve"}}, note="Whole patch and edge visible. Closed.",
                         photo_path=saved[0]["path"]))
            if rank:
                _sync_case(cid, "Resolved")
            else:
                e.repo.set_case_status(cid, "closed")
        else:
            pid, saved = store_proof_files(cid, g, evs, uploads)
            _insert(_row(cid, officer, "engineer", f"Proof of work submitted ({pid})", None, when,
                         {"proof": {"id": pid, "by": f"seed-{cid}", "files": saved}}, note=note,
                         photo_path=saved[0]["path"], department=g["department"]))
        made += 1
    return made


# ---------------------------------------------------------------- guided demo
@router.get("/photos/{name}")
def photo(name: str, case: str | None = Query(None)):
    """A demo photo of a finished repair. With ?case=, it carries the camera time (now) and the case's place,
    as a phone photo taken on site would."""
    data = demo_photo(name)
    if case:
        evs = _events("grievance", case)
        if case not in E().snapshot.case_info:
            raise HTTPException(404, f"No case {case}")
        data = stamp(data, now(), _grievance(case, evs)["lonlat"])
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.get("/tour/spot")
def tour_spot():
    """Where the guided demo's resident reports a pothole: on a mapped road with no case, so it starts a new one."""
    e = E()
    used = {c["asset_id"] for c in e.repo.cases()}
    roads = sorted((a for aid, a in e.assets.items() if a.get("type") == "road" and aid not in used
                    and a["_geojson"]["type"] == "LineString"), key=lambda a: a["id"])
    if not roads:
        raise HTTPException(409, "Every mapped road already has a case. Reset the demo data and try again.")
    a = roads[len(used) % len(roads)]
    coords = a["_geojson"]["coordinates"]
    i = len(coords) // 2
    (x1, y1), (x2, y2) = coords[i - 1], coords[i]
    dept = DEPARTMENTS[CATEGORY_OF["pothole"]]
    return {"asset_id": a["id"], "lon": round((x1 + x2) / 2, 7), "lat": round((y1 + y2) / 2, 7),
            "category": "pothole", "officer": dept["officers"][2], "department": dept["name"]}
