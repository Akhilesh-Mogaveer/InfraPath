"""F7: append-only override ledger, policy versions and the council justification PDF. Also F5 constraints."""
import pymupdf
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.repository import AppendOnlyError, override_ledger, policy_versions

REASON = "Pumpwell junction floods first every monsoon"


@pytest.fixture()
def client(fresh):
    from app.main import app

    with TestClient(app) as c:
        c.post("/api/demo/reset")
        yield c


def _queue(client):
    return {q["asset_id"]: q for q in client.get("/api/queue?limit=1000").json()["items"]}


def _override(client, **kw):
    body = {"asset_id": "D-14", "to_rank": 1, "reason": REASON, "approver": "Commissioner", "actor_role": "engineer"} | kw
    return client.post("/api/overrides", json=body)


# ---------------------------------------------------------------- A: validation and roles
def test_override_needs_reason_and_approver(client):
    assert _override(client, reason="").status_code == 422
    assert _override(client, reason="too short").status_code == 422
    assert _override(client, approver="").status_code == 422
    assert _override(client, approver="Mayor").status_code == 422
    body = {"asset_id": "D-14", "to_rank": 1, "actor_role": "engineer"}
    assert client.post("/api/overrides", json=body).status_code == 422
    assert len(client.get("/api/overrides").json()["items"]) == 1


def test_citizen_cannot_override(client):
    assert _override(client, actor_role="citizen").status_code == 403
    assert _override(client, actor_role="").status_code in (403, 422)


def test_override_creates_ovr_id_and_moves_final_rank_only(client):
    before = _queue(client)["D-14"]
    r = _override(client).json()
    assert r["override"]["override_id"] == "OVR-0002"
    assert r["message"] == "Audit record OVR-0002 created."
    after = _queue(client)["D-14"]
    for k in ("priority", "index", "pof", "cof", "E", "D", "Q", "computed_rank"):
        assert after[k] == before[k], k
    assert after["final_rank"] == 1 and after["override"]["id"] == "OVR-0002"
    q = client.get("/api/queue?limit=5").json()["items"]
    top = q[0]
    assert top["asset_id"] == "D-14" and top["final_rank"] == 1
    assert top["computed_rank"] == before["computed_rank"] and "policy_version" in top


def test_rank_out_of_range(client):
    n = len(_queue(client))
    assert _override(client, to_rank=0).status_code == 422
    assert _override(client, to_rank=n + 1).status_code == 422


# ---------------------------------------------------------------- B: append-only, hash chain, revert
def test_ledger_rejects_update_and_delete_in_sql(fresh):
    with pytest.raises(Exception, match="append-only"):
        with fresh.repo.engine.begin() as c:
            c.execute(text("UPDATE override_ledger SET reason = 'edited' WHERE seq = 1"))
    with pytest.raises(Exception, match="append-only"):
        with fresh.repo.engine.begin() as c:
            c.execute(text("DELETE FROM override_ledger"))
    with pytest.raises(Exception, match="append-only"):
        with fresh.repo.engine.begin() as c:
            c.execute(text("UPDATE policy_versions SET note = 'edited'"))
    assert fresh.repo.ledger()[0]["reason"] == "Moved up for the Dasara procession route on Saturday"


def test_ledger_rejects_update_and_delete_in_repository(fresh):
    with pytest.raises(AppendOnlyError):
        fresh.repo.update_row(override_ledger, override_ledger.c.seq == 1, {"reason": "edited"})
    with pytest.raises(AppendOnlyError):
        fresh.repo.delete_rows(override_ledger, override_ledger.c.seq == 1)
    with pytest.raises(AppendOnlyError):
        fresh.repo.update_row(policy_versions, policy_versions.c.version == 1, {"note": "edited"})
    with pytest.raises(AppendOnlyError):
        fresh.repo.add(override_ledger, {"reason": "bypass"})


def test_hash_chain_verifies_and_detects_corruption(fresh, client):
    _override(client)
    v = client.get("/api/overrides/verify").json()
    assert v == {**v, "valid": True, "checked": 2}
    # Simulate tampering by someone with raw database access: lift the guard, edit a row.
    with fresh.repo.engine.begin() as c:
        c.execute(text("DROP TRIGGER IF EXISTS override_ledger_no_update"))
        c.execute(text("UPDATE override_ledger SET reason = 'Edited after the fact' WHERE seq = 1"))
    bad = fresh.repo.verify_ledger()
    assert bad["valid"] is False and bad["first_bad"] == "OVR-0001" and bad["position"] == 1
    # The step-by-step check behind "Check the chain live" agrees: entry 1's hash no longer matches.
    steps = client.get("/api/overrides/verify/steps").json()["items"]
    assert steps[0]["override_id"] == "OVR-0001" and steps[0]["link_ok"] and not steps[0]["hash_ok"]
    assert steps[0]["recomputed_hash"] != steps[0]["stored_hash"]
    fresh.reset()
    assert fresh.repo.verify_ledger()["valid"]


def test_revert_is_a_new_entry(client, fresh):
    oid = _override(client).json()["override"]["override_id"]
    r = client.post(f"/api/overrides/{oid}/revert",
                    json={"reason": "Junction cleared by the ward crew", "approver": "Executive Engineer",
                          "actor_role": "engineer"})
    assert r.status_code == 200
    ledger = fresh.repo.ledger()
    assert len(ledger) == 3 and ledger[-1]["kind"] == "revert" and ledger[-1]["reverts"] == oid
    assert ledger[-1]["reason"].startswith(f"Reverted {oid}")
    assert ledger[1]["reason"] == REASON  # the original entry is untouched
    d14 = _queue(client)["D-14"]
    assert d14["override"] is None and d14["rank"] == d14["base_rank"]
    again = client.post(f"/api/overrides/{oid}/revert",
                        json={"reason": "Second revert of the same", "approver": "Commissioner", "actor_role": "engineer"})
    assert again.status_code == 409
    assert fresh.repo.verify_ledger() == {**fresh.repo.verify_ledger(), "valid": True, "checked": 3}


def test_ledger_list_filters_and_csv(client):
    _override(client, approver="Ward Engineer")
    items = client.get("/api/overrides").json()["items"]
    assert [i["override_id"] for i in items] == ["OVR-0002", "OVR-0001"]  # newest first
    assert all(len(i["hash_prefix"]) == 12 for i in items)
    assert [i["override_id"] for i in client.get("/api/overrides?approver=Ward Engineer").json()["items"]] == ["OVR-0002"]
    assert [i["override_id"] for i in client.get("/api/overrides?asset=R-1890").json()["items"]] == ["OVR-0001"]
    csv = client.get("/api/overrides/export.csv")
    assert csv.status_code == 200 and "text/csv" in csv.headers["content-type"]
    lines = csv.content.decode("utf-8-sig").splitlines()
    assert lines[0].startswith("override_id") and len(lines) == 3
    assert "+05:30" in lines[1] or "IST" in lines[1]


# ---------------------------------------------------------------- C: policy versions
def test_policy_save_creates_version_and_keeps_old(client, fresh):
    v1 = fresh.repo.policy_versions()[0]
    cur = client.get("/api/policy").json()
    w = {k: cur["weights"][k] for k in ("safety", "flood", "evidence", "equity", "cost_efficiency", "rain_threshold_mm")}
    out = client.put("/api/policy", json={**w, "flood": 1.3, "author": "Commissioner", "note": "Monsoon season weights"}).json()
    assert out["version"] == v1["version"] + 1
    rows = fresh.repo.policy_versions()
    assert len(rows) == 2
    assert rows[0]["weights_json"] == v1["weights_json"] and rows[0]["created_at"] == v1["created_at"]
    assert rows[1]["previous_weights_json"] == v1["weights_json"]
    newest = out["versions"][0]
    assert newest["label"] == "v2" and "Flood risk " in newest["diff_text"] and "→ 1.30" in newest["diff_text"]
    # a later override records the version in force
    assert _override(client).json()["override"]["policy_version"] == out["version"]


# ---------------------------------------------------------------- D: PDF
def _pdf_text(content: bytes) -> tuple[str, int]:
    doc = pymupdf.open(stream=content, filetype="pdf")
    return "\n".join(p.get_text() for p in doc), doc.page_count


def test_pdf_has_every_section(client):
    from app.pdf import SECTIONS, SUMMARY_SECTIONS

    _override(client)
    p = client.post("/api/optimize", json={"budget_lakh": 15, "crews": 4, "days": 7}).json()
    full = client.get(f"/api/export/justification.pdf?packageId={p['id']}")
    assert full.status_code == 200 and full.content[:4] == b"%PDF"
    body, pages = _pdf_text(full.content)
    for h in SECTIONS:
        assert h in body, h
    assert f"InfraPath · Mangaluru · Package {p['id']}" in body
    assert "OVR-0002" in body and "Page 1 of" in body
    summ = client.get(f"/api/export/justification.pdf?packageId={p['id']}&variant=summary")
    sbody, spages = _pdf_text(summ.content)
    for i, h in enumerate(SECTIONS):
            assert (h in sbody) == (h in SUMMARY_SECTIONS), h
    assert spages <= 3 < pages
    assert client.get(f"/api/export/justification.pdf?packageId={p['id']}&variant=other").status_code == 422


# ---------------------------------------------------------------- E: F5 optimizer
@pytest.mark.parametrize("budget,crews,days,cap", [(15, 4, 7, 40), (8, 2, 5, 30), (30, 6, 10, 50)])
def test_optimizer_respects_budget_crew_and_zone_cap(fresh, budget, crews, days, cap):
    r = fresh.optimize(budget, crews, days, zone_cap_pct=cap)
    assert r["totals"]["cost_inr"] <= budget * 100000
    assert r["totals"]["crew_days"] <= crews * days + 1e-6
    forced = {s["zone_name"]: 0 for s in r["selected"]}
    for s in r["selected"]:
        if s["included_by"]:
            forced[s["zone_name"]] += s["cost_inr"]
    for z in r["by_zone"]:
        assert z["cost_inr"] - forced.get(z["zone"], 0) <= cap / 100 * r["budget_inr"] + 1
    assert ("CBC" in r["method"] or "greedy" in r["method"].lower()) and r["solve_seconds"] < 3.5
    assert r["fcfs"]["risk_removed"] <= r["totals"]["risk_removed"] + 1e-6


def test_override_into_top_ranks_is_must_include(client):
    oid = _override(client).json()["override"]["override_id"]
    r = client.post("/api/optimize", json={"budget_lakh": 15, "crews": 4, "days": 7}).json()
    assert r["must_include"].get("D-14") == oid
    d14 = next(s for s in r["selected"] if s["asset_id"] == "D-14")
    assert d14["included_by"] == oid
    assert r["policy_version"] == client.get("/api/policy").json()["version"]


# ---------------------------------------------------------------- F: seed
def test_reset_seeds_exactly_one_override(fresh):
    led = fresh.repo.ledger()
    assert len(led) == 1
    e = led[0]
    assert (e["override_id"], e["asset_id"], e["approver"]) == ("OVR-0001", "R-1890", "Commissioner")
    assert e["reason"] == "Moved up for the Dasara procession route on Saturday" and e["new_rank"] == 1
    assert e["prev_hash"] == "0" * 64


# ---------------------------------------------------------------- Commissioner home: sign-off
def test_signoff_is_commissioner_only_and_once(client):
    assert client.get("/api/packages/latest").json() == {"package": None}
    p = client.post("/api/optimize", json={"budget_lakh": 15, "crews": 4, "days": 7}).json()
    latest = client.get("/api/packages/latest").json()["package"]
    assert latest["id"] == p["id"] and latest["signoff"] is None and latest["totals"]["jobs"] == p["totals"]["jobs"]
    assert client.post(f"/api/packages/{p['id']}/signoff", json={"actor_role": "engineer"}).status_code == 403
    assert client.post("/api/packages/PK-9999/signoff", json={"actor_role": "commissioner"}).status_code == 404
    ok = client.post(f"/api/packages/{p['id']}/signoff", json={"actor_role": "commissioner"})
    assert ok.status_code == 200 and ok.json()["message"] == f"{p['id']} signed off for council."
    assert client.post(f"/api/packages/{p['id']}/signoff", json={"actor_role": "commissioner"}).status_code == 409
    assert client.get("/api/packages/latest").json()["package"]["signoff"]["by"] == "Commissioner"
    body, _ = _pdf_text(client.get(f"/api/export/justification.pdf?packageId={p['id']}").content)
    assert "Signed off for council in InfraPath by the Commissioner" in body
