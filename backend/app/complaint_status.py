"""Complaint status: anyone who complained can look their complaint up by its number, with or without an account.

The number is either the report number they were given (RP-…) or the case number (C-…). The answer says
where the complaint has got to in plain stages, who has it, how long the department took against its target,
what has happened, and, once the work is verified, the photos of the finished repair.

What it never says: who complained, or anything about the other people who reported the same thing. Staff
notes are left out too, except the reason when a complaint is closed without repair or proof is sent back,
because those are the citizen's business. Unverified proof is mentioned but not shown.
"""
from __future__ import annotations

import re

from fastapi import APIRouter, HTTPException

from .ops import E, _events, _grievance, _iso
from .proofs import proofs_of

router = APIRouter(prefix="/api/ops", tags=["complaint status"])

STAGES = ["received", "checking", "assigned", "working", "verifying", "fixed"]
STAGE_OF = {"Submitted": 0, "Under Review": 1, "Assigned": 2, "In Progress": 3, "Resolved": 5}


def _event(ev: dict) -> dict | None:
    d = ev.get("data") or {}
    a = ev["action"]
    if "proof" in d:
        return {"kind": "proof_submitted", "text": "The officer sent proof that the work is done", "status": None}
    if "proof_decision" in d:
        ok = d["proof_decision"]["decision"] == "approve"
        return {"kind": "proof_verified" if ok else "proof_returned",
                "text": "The proof was checked and the complaint closed" if ok else "The proof was sent back for more work",
                "status": ev["status"], "note": "" if ok else (ev["note"] or "")}
    if a.startswith("Assigned to"):
        return {"kind": "assigned", "text": a, "status": ev["status"], "officer": ev["officer"]}
    if a.startswith("Status changed to"):
        return {"kind": "status", "text": a, "status": ev["status"],
                "note": (ev["note"] or "") if ev["status"] == "Rejected" else ""}
    if a.startswith("Field inspection"):
        return {"kind": "inspection", "text": "An inspector visited and photographed it", "status": None}
    return None


@router.get("/status/{ref}")
def complaint_status(ref: str):
    e = E()
    ref = ref.strip().upper()
    report = None
    if re.fullmatch(r"RP-\d+", ref):
        report = next((r for r in e._reports if r["id"] == ref), None)
        if not report:
            raise HTTPException(404, f"No complaint has the number {ref}. Check the number on your receipt.")
        cid = report["case_id"]
    elif re.fullmatch(r"C-\d+", ref):
        cid = ref
    else:
        raise HTTPException(422, "Enter a report number like RP-00485 or a case number like C-0290.")
    if cid not in e.snapshot.case_info:
        raise HTTPException(404, f"No complaint has the number {ref}. Check the number on your receipt.")

    evs = _events("grievance", cid)
    g = _grievance(cid, evs)
    stage = STAGE_OF.get(g["status"], 0)
    if g["status"] == "In Progress" and g["proof_state"] == "pending":
        stage = 4

    timeline = [{"kind": "received", "text": "Complaint received", "status": "Submitted", "at": g["created_at"]}]
    if report and _iso(report["created_at"]) != g["created_at"]:
        timeline.append({"kind": "your_report", "text": f"Your report {report['id']} joined this complaint",
                         "status": None, "at": _iso(report["created_at"])})
    for ev in evs:
        v = _event(ev)
        if v:
            timeline.append({**v, "at": _iso(ev["created_at"]), "seeded": bool((ev.get("data") or {}).get("seeded"))})
    timeline.sort(key=lambda t: t["at"])

    proofs = proofs_of(cid, evs, public=True)
    verified = next((p for p in reversed(proofs) if p["state"] == "verified"), None)
    pending = next((p for p in reversed(proofs) if p["state"] == "pending"), None)
    hours = None
    if g["assigned_at"]:
        from datetime import datetime
        hours = round((datetime.fromisoformat(g["assigned_at"]) - datetime.fromisoformat(g["created_at"])).total_seconds() / 3600, 1)

    return {
        "ref": ref, "case_id": cid, "report": {"id": report["id"], "at": _iso(report["created_at"])} if report else None,
        "category": g["server_category"], "title": g["title"], "asset_id": g["asset_id"], "asset_name": g["asset_name"],
        "zone_name": g["zone_name"], "lonlat": g["lonlat"], "department": g["department"], "sla_hours": g["sla_hours"],
        "status": g["status"], "stage": stage, "stages": STAGES, "closed_without_repair": g["status"] == "Rejected",
        "officer": g["officer"], "assigned_at": g["assigned_at"], "hours_to_assign": hours,
        "assigned_in_time": None if hours is None else not g["assigned_late"], "overdue": g["overdue"],
        "deadline": g["deadline"], "report_count": g["report_count"], "created_at": g["created_at"],
        "updated_at": g["updated_at"], "resolved_at": g["resolved_at"], "timeline": timeline,
        "proof": {"state": "verified", "at": verified["decided_at"],
                  "photos": [f["url"] for f in verified["files"] if f["kind"] == "photo"]} if verified
        else {"state": "pending", "at": pending["submitted_at"], "photos": []} if pending else None,
    }
