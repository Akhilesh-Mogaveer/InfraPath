"""Proof of work and the public complaint status."""
import io
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw


@pytest.fixture()
def client(fresh):
    from app.main import app

    with TestClient(app) as c:
        c.post("/api/demo/reset")
        yield c


def _login(client, who: str) -> dict:
    r = client.post("/api/auth/login", json={"email": f"{who}@infrapath.demo", "password": "password123"})
    assert r.status_code == 200, r.text
    return {"authorization": f"Bearer {r.json()['token']}"}


def _photo(seed: int = 0, taken: datetime | None = None, lonlat: tuple[float, float] | None = None) -> bytes:
    import random

    rnd = random.Random(seed)
    im = Image.new("RGB", (800, 600), (128, 128, 128))
    d = ImageDraw.Draw(im)
    for _ in range(60):  # distinct, sharp pictures: random blocks of light and dark
        x, y = rnd.randrange(0, 760), rnd.randrange(0, 560)
        d.rectangle((x, y, x + rnd.randrange(40, 260), y + rnd.randrange(40, 200)), fill=(rnd.randrange(256),) * 3)
    ex = Image.Exif()
    if taken:
        ex.get_ifd(0x8769)[36867] = taken.strftime("%Y:%m:%d %H:%M:%S")
    if lonlat:
        def dms(v):
            v = abs(v)
            dd = int(v); mm = int((v - dd) * 60); ss = round(((v - dd) * 60 - mm) * 60, 2)
            return (float(dd), float(mm), float(ss))
        g = ex.get_ifd(0x8825)
        g[1], g[2], g[3], g[4] = "N", dms(lonlat[1]), "E", dms(lonlat[0])
    buf = io.BytesIO()
    im.save(buf, "JPEG", exif=ex)
    return buf.getvalue()


def _in_progress(client, staff) -> str:
    cid = client.get("/api/ops/grievances?status=In%20Progress").json()["items"][0]["id"]
    return cid


def _submit(client, cid, staff, files, note="Patched the potholes and relaid the edge"):
    return client.post(f"/api/ops/grievances/{cid}/proof", headers=staff, data={"note": note},
                       files=[("files", f) for f in files])


def test_proof_is_checked_and_needs_a_second_person(client):
    eng, com, cit = _login(client, "engineer"), _login(client, "commissioner"), _login(client, "citizen")
    cid = _in_progress(client, eng)
    g = client.get(f"/api/ops/grievances/{cid}").json()
    pdf = b"%PDF-1.4\n% measurement sheet\n"

    assert _submit(client, cid, cit, [("a.jpg", _photo(1), "image/jpeg")]).status_code == 403
    assert _submit(client, cid, eng, [("a.jpg", _photo(1), "image/jpeg")], note="done").status_code == 422
    assert _submit(client, cid, eng, [("m.pdf", pdf, "application/pdf")]).status_code == 422  # a photo is required
    assert _submit(client, cid, eng, [("x.txt", b"hello", "text/plain")]).status_code == 422

    taken = datetime.now() + timedelta(minutes=-5)
    r = _submit(client, cid, eng, [("after.jpg", _photo(1, taken, tuple(g["lonlat"])), "image/jpeg"),
                                   ("far.jpg", _photo(2, taken, (74.70, 12.70)), "image/jpeg"),
                                   ("sheet.pdf", pdf, "application/pdf")])
    assert r.status_code == 200, r.text
    after = r.json()
    assert after["status"] == "In Progress" and after["proof_state"] == "pending"
    pid = after["proof_id"]
    assert _submit(client, cid, eng, [("again.jpg", _photo(3), "image/jpeg")]).status_code == 409  # one at a time

    p = client.get(f"/api/ops/proofs/{pid}").json()
    near, far, doc = p["files"]
    assert doc["kind"] == "document" and client.get(doc["url"]).headers["content-type"] == "application/pdf"
    by = lambda f, k: next(c for c in f["checks"] if c["id"] == k)["result"]
    assert by(near, "place") == "pass" and by(near, "time") == "pass" and by(near, "fresh") == "pass"
    assert by(far, "place") == "fail"
    assert p["summary"]["fail"] == 1
    assert pid in [x["id"] for x in client.get("/api/ops/proofs").json()["items"]]

    # The person who submitted it cannot verify it; sending back needs a reason.
    assert client.post(f"/api/ops/proofs/{pid}/decision", headers=eng, json={"decision": "approve"}).status_code == 403
    assert client.post(f"/api/ops/proofs/{pid}/decision", headers=com, json={"decision": "reject"}).status_code == 422
    r = client.post(f"/api/ops/proofs/{pid}/decision", headers=com, json={"decision": "reject", "note": "The far photo is not this road"})
    assert r.json()["state"] == "returned"
    g = client.get(f"/api/ops/grievances/{cid}").json()
    assert g["status"] == "In Progress" and g["proof_state"] == "returned" and not g["after_photo_url"]

    # Second attempt, approved: the grievance closes, its case closes, and the after photo is the proof's.
    r = _submit(client, cid, eng, [("after2.jpg", _photo(4, taken, tuple(g["lonlat"])), "image/jpeg")])
    pid2 = r.json()["proof_id"]
    assert pid2 != pid
    assert client.post(f"/api/ops/proofs/{pid2}/decision", headers=com, json={"decision": "approve"}).json()["state"] == "verified"
    assert client.post(f"/api/ops/proofs/{pid2}/decision", headers=com, json={"decision": "approve"}).status_code == 409
    g = client.get(f"/api/ops/grievances/{cid}").json()
    assert g["status"] == "Resolved" and g["proof_state"] == "verified" and pid2 in g["after_photo_url"]
    assert client.get(f"/api/cases/{cid}").json()["status"] == "Closed"


def test_a_resubmitted_photo_is_flagged(client):
    eng = _login(client, "engineer")
    cid = _in_progress(client, eng)
    same = _photo(7)
    r = _submit(client, cid, eng, [("one.jpg", same, "image/jpeg"), ("two.jpg", same, "image/jpeg")])
    p = client.get(f"/api/ops/proofs/{r.json()['proof_id']}").json()
    fresh = [next(c for c in f["checks"] if c["id"] == "fresh") for f in p["files"]]
    assert fresh[0]["result"] == "pass" and fresh[1]["result"] == "fail"


def test_complaint_status_by_report_or_case_number(client):
    eng, com, cit = _login(client, "engineer"), _login(client, "commissioner"), _login(client, "citizen")
    r = client.post("/api/ops/reports", headers=cit, data={"lon": "74.8562", "lat": "12.8698", "category": "pothole", "note": "deep"})
    sent = r.json()
    rp, cid = sent["report_id"], sent["case_id"]

    s = client.get(f"/api/ops/status/{rp.lower()}").json()
    assert s["case_id"] == cid and s["report"]["id"] == rp and s["stages"][s["stage"]] in ("received", "checking", "assigned", "working")
    assert any(t["kind"] in ("received", "your_report") for t in s["timeline"])
    body = str(client.get(f"/api/ops/status/{cid}").json())
    assert "citizen@" not in body and "Rohan" not in body  # never who complained
    assert client.get("/api/ops/status/RP-99999").status_code == 404
    assert client.get("/api/ops/status/hello").status_code == 422

    # Take it through to verified proof: the status page shows the stages and the verified photo.
    url = f"/api/ops/grievances/{cid}"
    g = client.get(url).json()
    if g["status"] in ("Submitted", "Under Review"):
        client.post(f"{url}/assign", headers=eng, json={"officer": g["officers"][0]})
    client.post(f"{url}/status", headers=eng, json={"status": "In Progress"})
    pid = _submit(client, cid, eng, [("a.jpg", _photo(9), "image/jpeg")]).json()["proof_id"]
    s = client.get(f"/api/ops/status/{rp}").json()
    assert s["stage"] == 4 and s["proof"]["state"] == "pending" and s["proof"]["photos"] == []
    client.post(f"/api/ops/proofs/{pid}/decision", headers=com, json={"decision": "approve"})
    s = client.get(f"/api/ops/status/{rp}").json()
    assert s["stage"] == 5 and s["status"] == "Resolved" and len(s["proof"]["photos"]) == 1
    assert [t["kind"] for t in s["timeline"]][-1] == "proof_verified"


def test_demo_seeds_proofs_for_work_verification(client):
    """Work verification starts with four seeded cases: three proofs waiting (one with a repeated photo the
    check catches), and one case whose first proof was sent back and second verified."""
    d = client.get("/api/ops/proofs?state=all").json()
    assert d["counts"] == {"pending": 3, "verified": 1, "returned": 1}
    cases = {p["case_id"] for p in d["items"]}
    assert len(cases) == 4
    waiting = [p for p in d["items"] if p["state"] == "pending"]
    assert sorted(p["summary"]["fail"] for p in waiting) == [0, 0, 1]
    assert all(p["status"] == "In Progress" for p in waiting)
    done = next(p for p in d["items"] if p["state"] == "verified")
    assert done["status"] == "Resolved" and done["decided_by"] == "Commissioner Office"
    assert client.get(f"/api/ops/status/{done['case_id']}").json()["proof"]["state"] == "verified"
    # seeded proofs are not anyone's real submission, so the demo commissioner can decide them
    r = client.post(f"/api/ops/proofs/{waiting[0]['id']}/decision", json={"decision": "approve"},
                    headers=_login(client, "commissioner"))
    assert r.status_code == 200 and r.json()["state"] == "verified"
    # a second reset brings the same four back
    client.post("/api/demo/reset")
    assert client.get("/api/ops/proofs?state=all").json()["counts"] == {"pending": 3, "verified": 1, "returned": 1}


def test_demo_tour_spot_and_photos(client):
    spot = client.get("/api/demo/tour/spot").json()
    assert spot["asset_id"].startswith("R-") and spot["category"] == "pothole"
    plain = client.get("/api/demo/photos/after-patch-7.jpg")
    assert plain.status_code == 200 and plain.headers["content-type"] == "image/jpeg"
    stamped = client.get("/api/demo/photos/after-patch-7.jpg?case=C-0290")
    assert stamped.status_code == 200 and stamped.content != plain.content
    assert client.get("/api/demo/photos/..%2Fseed%2Fmeta.json").status_code == 404
