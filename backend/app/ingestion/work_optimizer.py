"""Municipal maintenance budget & work-package 0/1 ILP optimizer (isolated from Mangaluru engine).

Uses PuLP (PULP_CBC_CMD) for exact 0/1 Integer Linear Programming optimization over
explainable Phase 5 infrastructure risk recommendations. Never fabricates verified municipal
costs: unavailable estimates are explicitly flagged as requiring municipal estimates (or marked
illustrative when sandbox mode is requested).
"""
from __future__ import annotations

import csv
import io
import json
import time
from pathlib import Path
from typing import Any

from .risk_intelligence import build_risk_intelligence
from .sources import DEFAULT_PROCESSED_DIR, SOURCES_CSV, city_slug, utc_now_iso
from .storage import sanitize_csv_cell
from .validators import scrub_inline_pii

# Explicit non-verified planning heuristics ONLY used when allow_illustrative_estimates=True.
# Never presented as verified municipal contract figures.
_ILLUSTRATIVE_UNIT_COST_INR: dict[str, tuple[int, float]] = {
    "storm  water drain(swd)": (180_000, 4.0),
    "storm water drain(swd)": (180_000, 4.0),
    "lakes": (220_000, 5.0),
    "water crisis": (120_000, 3.0),
    "road maintenance(engg)": (140_000, 3.5),
    "road infrastructure": (160_000, 4.0),
    "major roads": (240_000, 5.0),
    "traffic engineer cell (tec)": (95_000, 2.5),
    "electrical": (45_000, 1.5),
    "forest": (35_000, 1.5),
    "solid waste (garbage) related": (30_000, 1.0),
    "sanitation": (40_000, 1.5),
    "optical fiber cables (ofc)": (55_000, 2.0),
    "parks and play grounds": (65_000, 2.0),
    "roads": (140_000, 3.5),
    "drains": (180_000, 4.0),
    "water": (120_000, 3.0),
    "waste": (30_000, 1.0),
}
_DEFAULT_ILLUSTRATIVE = (75_000, 2.0)


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)


def load_repair_estimates(
    city: str = "Bengaluru",
    *,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
) -> dict[str, Any]:
    path = processed_dir / city_slug(city) / "repair_estimates.json"
    doc = _read_json(path, default={"city": city, "estimates": {}})
    if not isinstance(doc, dict) or not isinstance(doc.get("estimates"), dict):
        return {"city": city, "estimates": {}}
    return doc


def save_repair_estimate(
    problem_id: str,
    *,
    city: str = "Bengaluru",
    estimated_cost_inr: int,
    estimated_crew_days: float,
    estimator_role: str = "Municipal Engineer",
    notes: str = "",
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
) -> dict[str, Any]:
    """Persist a verified municipal cost & crew-day estimate cleanly isolated by city."""
    if estimated_cost_inr <= 0:
        raise ValueError("estimated_cost_inr must be greater than 0.")
    if estimated_crew_days <= 0:
        raise ValueError("estimated_crew_days must be greater than 0.")

    path = processed_dir / city_slug(city) / "repair_estimates.json"
    doc = load_repair_estimates(city, processed_dir=processed_dir)
    entry = {
        "problem_id": problem_id,
        "estimated_cost_inr": int(estimated_cost_inr),
        "estimated_crew_days": round(float(estimated_crew_days), 2),
        "estimator_role": scrub_inline_pii((estimator_role or "Municipal Engineer").strip()) or "Municipal Engineer",
        "notes": scrub_inline_pii((notes or "").strip()),
        "updated_at": utc_now_iso(),
    }
    doc["estimates"][problem_id] = entry
    doc["updated_at"] = entry["updated_at"]
    _write_json(path, doc)
    return entry


def _expected_risk_reduction(rec: dict[str, Any]) -> float:
    """Compute explainable expected risk reduction as moving PoF toward post-remediation baseline."""
    current = float(rec.get("risk_score") or 0.0)
    cof = float(rec.get("cof") or 1.0)
    pof = float(rec.get("pof") or 1.0)
    # Conservative residual PoF = 1.0 + 0.15 * (pof - 1.0) (never claims 100% permanent risk elimination)
    residual_pof = 1.0 + 0.15 * max(0.0, pof - 1.0)
    residual_risk = residual_pof * cof
    return round(max(0.0, current - residual_risk), 2)


def _illustrative_estimate(rec: dict[str, Any]) -> tuple[int, float]:
    cat_key = " ".join(str(rec.get("category") or "").strip().lower().split())
    base_cost, base_crew = _ILLUSTRATIVE_UNIT_COST_INR.get(cat_key, _DEFAULT_ILLUSTRATIVE)
    cnt = max(1, int((rec.get("measured_inputs") or {}).get("distinct_complaints") or 1))
    # Sublinear scaling for multi-ticket clusters so estimates remain realistic
    scale = 1.0 + 0.25 * min(6, cnt - 1)
    cost = int(round((base_cost * scale) / 1000.0) * 1000)
    crew = round(base_crew * (1.0 + 0.2 * min(6, cnt - 1)), 1)
    return cost, crew


def build_candidate_repairs(
    recommendations: list[dict[str, Any]],
    *,
    estimates_map: dict[str, Any],
    include_non_infrastructure: bool = False,
    allow_illustrative_estimates: bool = True,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Convert Phase 5 recommendations into candidate repairs and track missing municipal estimates."""
    eligible: list[dict[str, Any]] = []
    missing_estimates: list[dict[str, Any]] = []

    for rec in recommendations:
        if rec.get("verification_status") == "rejected":
            continue
        if not include_non_infrastructure and not rec.get("is_infrastructure_category", True):
            continue

        pid = rec["recommendation_id"]
        saved = estimates_map.get(pid)
        exp_red = _expected_risk_reduction(rec)
        provenance = rec.get("source_provenance") or {}
        base = {
            "problem_id": pid,
            "ward": rec["ward"],
            "category": rec["category"],
            "top_subcategory": rec.get("top_subcategory"),
            "is_infrastructure_category": bool(rec.get("is_infrastructure_category", True)),
            "current_risk_score": float(rec.get("risk_score") or 0.0),
            "risk_tier": rec.get("effective_risk_tier") or rec.get("risk_tier") or "Low",
            "expected_risk_reduction": exp_red,
            "evidence_confidence": {
                "score": float(rec.get("confidence_score") or 0.0),
                "level": rec.get("confidence_level") or "Low",
            },
            "source_provenance": provenance,
            "earliest_date": provenance.get("earliest_date") or "",
            "requires_municipal_approval": True,
            "why_prioritized": rec.get("why_prioritized") or "",
        }

        if isinstance(saved, dict) and saved.get("estimated_cost_inr") and saved.get("estimated_crew_days"):
            eligible.append(
                {
                    **base,
                    "estimated_cost_inr": int(saved["estimated_cost_inr"]),
                    "estimated_crew_days": float(saved["estimated_crew_days"]),
                    "cost_status": "verified_municipal_estimate",
                    "cost_note": f"Verified estimate ({saved.get('estimator_role', 'Municipal Engineer')})",
                }
            )
        elif allow_illustrative_estimates:
            ill_cost, ill_crew = _illustrative_estimate(rec)
            eligible.append(
                {
                    **base,
                    "estimated_cost_inr": ill_cost,
                    "estimated_crew_days": ill_crew,
                    "cost_status": "illustrative_planning_estimate",
                    "cost_note": "Illustrative heuristic only — requires municipal engineering estimate",
                }
            )
        else:
            missing_estimates.append(
                {
                    **base,
                    "estimated_cost_inr": None,
                    "estimated_crew_days": None,
                    "cost_status": "requires_municipal_estimate",
                    "cost_note": "Unavailable verified repair cost / crew-days; excluded until municipal estimate is entered.",
                    "exclusion_reason": "Requires municipal cost & crew estimate",
                }
            )

    return eligible, missing_estimates


def _check_constraints(
    item: dict[str, Any],
    *,
    spent: int,
    crew_used: float,
    ward_spent: dict[str, int],
    ward_counts: dict[str, int],
    budget_inr: int,
    crew_capacity: float,
    ward_cap_inr: float | None,
    max_repairs_per_ward: int | None,
) -> bool:
    cost = int(item["estimated_cost_inr"])
    crew = float(item["estimated_crew_days"])
    w = item["ward"]
    if spent + cost > budget_inr:
        return False
    if crew_used + crew > crew_capacity + 1e-9:
        return False
    if ward_cap_inr is not None and ward_spent.get(w, 0) + cost > ward_cap_inr + 1e-9:
        return False
    if max_repairs_per_ward is not None and ward_counts.get(w, 0) + 1 > max_repairs_per_ward:
        return False
    return True


def _run_greedy_strategy(
    ordered: list[dict[str, Any]],
    *,
    budget_inr: int,
    crew_capacity: float,
    ward_cap_inr: float | None,
    max_repairs_per_ward: int | None,
) -> list[dict[str, Any]]:
    selected: list[dict[str, Any]] = []
    spent = 0
    crew_used = 0.0
    ward_spent: dict[str, int] = {}
    ward_counts: dict[str, int] = {}
    for item in ordered:
        if _check_constraints(
            item,
            spent=spent,
            crew_used=crew_used,
            ward_spent=ward_spent,
            ward_counts=ward_counts,
            budget_inr=budget_inr,
            crew_capacity=crew_capacity,
            ward_cap_inr=ward_cap_inr,
            max_repairs_per_ward=max_repairs_per_ward,
        ):
            selected.append(item)
            spent += int(item["estimated_cost_inr"])
            crew_used += float(item["estimated_crew_days"])
            w = item["ward"]
            ward_spent[w] = ward_spent.get(w, 0) + int(item["estimated_cost_inr"])
            ward_counts[w] = ward_counts.get(w, 0) + 1
    return selected


def _solve_milp(
    candidates: list[dict[str, Any]],
    *,
    budget_inr: int,
    crew_capacity: float,
    ward_cap_inr: float | None,
    max_repairs_per_ward: int | None,
    time_limit_s: float = 3.0,
) -> tuple[list[dict[str, Any]], str, float, str]:
    """Solve exact 0/1 ILP maximizing total expected risk reduction via PuLP (PULP_CBC_CMD)."""
    t0 = time.perf_counter()
    if not candidates or budget_inr <= 0 or crew_capacity <= 0:
        return [], "trivial (zero capacity or candidates)", 0.0, "Optimal"

    try:
        import pulp

        prob = pulp.LpProblem("municipal_work_package", pulp.LpMaximize)
        x = {i: pulp.LpVariable(f"x_{i}", cat="Binary") for i in range(len(candidates))}

        prob += pulp.lpSum(candidates[i]["expected_risk_reduction"] * x[i] for i in range(len(candidates)))
        prob += pulp.lpSum(candidates[i]["estimated_cost_inr"] * x[i] for i in range(len(candidates))) <= budget_inr
        prob += pulp.lpSum(candidates[i]["estimated_crew_days"] * x[i] for i in range(len(candidates))) <= crew_capacity

        if ward_cap_inr is not None or max_repairs_per_ward is not None:
            by_ward: dict[str, list[int]] = {}
            for i, c in enumerate(candidates):
                by_ward.setdefault(c["ward"], []).append(i)
            for idxs in by_ward.values():
                if ward_cap_inr is not None:
                    prob += pulp.lpSum(candidates[i]["estimated_cost_inr"] * x[i] for i in idxs) <= ward_cap_inr
                if max_repairs_per_ward is not None:
                    prob += pulp.lpSum(x[i] for i in idxs) <= max_repairs_per_ward

        avail = pulp.listSolvers(onlyAvailable=True)
        if "PULP_CBC_CMD" in avail:
            solver = pulp.PULP_CBC_CMD(msg=False, timeLimit=time_limit_s)
            method = "0/1 ILP (PuLP + PULP_CBC_CMD)"
        elif "HiGHS" in avail:
            solver = pulp.HiGHS(msg=False, timeLimit=time_limit_s)
            method = "0/1 ILP (PuLP + HiGHS)"
        else:
            raise RuntimeError("No MILP solver binary available in PuLP.")

        prob.solve(solver)
        elapsed = round(time.perf_counter() - t0, 4)
        status = pulp.LpStatus.get(prob.status, "Unknown")
        if status != "Optimal":
            raise RuntimeError(f"MILP solver returned non-optimal status: {status}")

        selected = [candidates[i] for i in range(len(candidates)) if (x[i].value() or 0) > 0.5]
        return selected, method, elapsed, status
    except Exception:
        # Deterministic efficiency fallback only if external MILP binary fails
        ordered = sorted(
            candidates,
            key=lambda c: (-c["expected_risk_reduction"] / max(1, c["estimated_cost_inr"]), -c["current_risk_score"]),
        )
        selected = _run_greedy_strategy(
            ordered,
            budget_inr=budget_inr,
            crew_capacity=crew_capacity,
            ward_cap_inr=ward_cap_inr,
            max_repairs_per_ward=max_repairs_per_ward,
        )
        return selected, "greedy efficiency (fallback)", round(time.perf_counter() - t0, 4), "Fallback"


def _summarize_allocation(
    selected: list[dict[str, Any]],
    *,
    budget_inr: int,
    crew_capacity: float,
) -> dict[str, Any]:
    spent = sum(int(i["estimated_cost_inr"]) for i in selected)
    crew_used = round(sum(float(i["estimated_crew_days"]) for i in selected), 2)
    risk_red = round(sum(float(i["expected_risk_reduction"]) for i in selected), 2)
    util_pct = round((crew_used / crew_capacity) * 100.0, 1) if crew_capacity > 0 else 0.0
    return {
        "selected_repairs": len(selected),
        "total_estimated_expenditure": spent,
        "remaining_budget": max(0, budget_inr - spent),
        "expected_risk_reduction": risk_red,
        "crew_days_used": crew_used,
        "crew_capacity": round(crew_capacity, 2),
        "crew_utilization_pct": util_pct,
        "selected_ids": [i["problem_id"] for i in selected],
    }


def _explain_unselected(
    unselected: list[dict[str, Any]],
    *,
    selected: list[dict[str, Any]],
    budget_inr: int,
    crew_capacity: float,
    ward_cap_inr: float | None,
    max_repairs_per_ward: int | None,
) -> list[dict[str, Any]]:
    spent = sum(int(i["estimated_cost_inr"]) for i in selected)
    crew_used = sum(float(i["estimated_crew_days"]) for i in selected)
    remaining_budget = max(0, budget_inr - spent)
    remaining_crew = max(0.0, crew_capacity - crew_used)

    ward_spent: dict[str, int] = {}
    ward_cnt: dict[str, int] = {}
    for s in selected:
        w = s["ward"]
        ward_spent[w] = ward_spent.get(w, 0) + int(s["estimated_cost_inr"])
        ward_cnt[w] = ward_cnt.get(w, 0) + 1

    out: list[dict[str, Any]] = []
    ranked = sorted(unselected, key=lambda c: (-c["current_risk_score"], -c["expected_risk_reduction"]))
    for item in ranked:
        cost = int(item["estimated_cost_inr"])
        crew = float(item["estimated_crew_days"])
        w = item["ward"]
        reasons: list[str] = []
        if budget_inr <= 0 or crew_capacity <= 0:
            reasons.append("Zero budget or zero crew capacity available")
        else:
            if cost > budget_inr:
                reasons.append("Single repair cost exceeds total budget")
            elif cost > remaining_budget:
                reasons.append("Insufficient remaining budget after higher-efficiency combination")
            if crew > crew_capacity:
                reasons.append("Single repair crew-days exceeds total crew capacity")
            elif crew > remaining_crew + 1e-9:
                reasons.append("Insufficient remaining crew-days")
            if ward_cap_inr is not None and ward_spent.get(w, 0) + cost > ward_cap_inr + 1e-9:
                reasons.append("Exceeds ward-level budget cap")
            if max_repairs_per_ward is not None and ward_cnt.get(w, 0) + 1 > max_repairs_per_ward:
                reasons.append("Ward repair count limit reached")
        if not reasons:
            reasons.append("Trade-off: alternative subset delivered higher total risk reduction")
        out.append({**item, "exclusion_reason": "; ".join(reasons)})
    return out


def optimize_municipal_work_package(
    *,
    city: str = "Bengaluru",
    budget_inr: int = 500_000,
    crews: int = 4,
    working_days: int = 7,
    ward_budget_cap_pct: float | None = None,
    max_repairs_per_ward: int | None = None,
    include_non_infrastructure: bool = False,
    require_verified_costs: bool = False,
    candidates_override: list[dict[str, Any]] | None = None,
    processed_dir: Path = DEFAULT_PROCESSED_DIR,
    csv_path: Path = SOURCES_CSV,
) -> dict[str, Any]:
    """Run 0/1 ILP optimization and compare against FCFS and Highest-Risk-First allocations."""
    budget = max(0, int(budget_inr))
    crew_count = max(0, int(crews))
    days = max(0, int(working_days))
    crew_capacity = float(crew_count * days)
    ward_cap_inr = (
        round((float(ward_budget_cap_pct) / 100.0) * budget, 2)
        if ward_budget_cap_pct is not None and 0 < float(ward_budget_cap_pct) < 100.0
        else None
    )

    if candidates_override is not None:
        raw_recs = candidates_override
    else:
        risk_doc = build_risk_intelligence(
            city=city,
            limit=None,
            processed_dir=processed_dir,
            csv_path=csv_path,
        )
        if risk_doc.get("empty"):
            return {
                "city": city,
                "empty": True,
                "empty_reason": risk_doc.get("empty_reason") or f"No municipal risk candidates exist for {city}.",
                "requires_municipal_approval": True,
                "constraints": {
                    "budget_inr": budget,
                    "crews": crew_count,
                    "working_days": days,
                    "crew_capacity": crew_capacity,
                    "ward_budget_cap_pct": ward_budget_cap_pct,
                    "max_repairs_per_ward": max_repairs_per_ward,
                },
                "comparison": None,
                "selected": [],
                "unselected_high_risk": [],
                "missing_estimate_items": [],
            }
        raw_recs = list(risk_doc.get("recommendations") or [])

    estimates_doc = load_repair_estimates(city, processed_dir=processed_dir)
    candidates, missing_estimates = build_candidate_repairs(
        raw_recs,
        estimates_map=estimates_doc.get("estimates", {}),
        include_non_infrastructure=include_non_infrastructure,
        allow_illustrative_estimates=not require_verified_costs,
    )

    infeasibility_notes: list[str] = []
    if budget <= 0 or crew_capacity <= 0:
        infeasibility_notes.append("Budget or crew-day capacity is zero; no repairs can be scheduled.")
    elif candidates and not any(
        int(c["estimated_cost_inr"]) <= budget and float(c["estimated_crew_days"]) <= crew_capacity
        for c in candidates
    ):
        infeasibility_notes.append(
            "Infeasible constraint set: every eligible candidate repair exceeds current budget or crew-day capacity."
        )
    if require_verified_costs and missing_estimates:
        infeasibility_notes.append(
            f"{len(missing_estimates)} candidate(s) excluded because verified municipal cost/crew estimates are unavailable."
        )

    # 1. Exact 0/1 ILP optimization
    opt_selected, solver_method, solve_s, solver_status = _solve_milp(
        candidates,
        budget_inr=budget,
        crew_capacity=crew_capacity,
        ward_cap_inr=ward_cap_inr,
        max_repairs_per_ward=max_repairs_per_ward,
    )
    opt_selected_sorted = sorted(opt_selected, key=lambda c: (-c["expected_risk_reduction"], -c["current_risk_score"]))

    # 2. Baseline A: First-Come-First-Served (oldest reported date first)
    fcfs_ordered = sorted(
        candidates,
        key=lambda c: (c.get("earliest_date") or "9999-99-99", c["problem_id"]),
    )
    fcfs_selected = _run_greedy_strategy(
        fcfs_ordered,
        budget_inr=budget,
        crew_capacity=crew_capacity,
        ward_cap_inr=ward_cap_inr,
        max_repairs_per_ward=max_repairs_per_ward,
    )

    # 3. Baseline B: Highest-Risk-First (greedy descending current risk score)
    hrf_ordered = sorted(
        candidates,
        key=lambda c: (-c["current_risk_score"], -c["expected_risk_reduction"], c["problem_id"]),
    )
    hrf_selected = _run_greedy_strategy(
        hrf_ordered,
        budget_inr=budget,
        crew_capacity=crew_capacity,
        ward_cap_inr=ward_cap_inr,
        max_repairs_per_ward=max_repairs_per_ward,
    )

    opt_ids = {i["problem_id"] for i in opt_selected_sorted}
    unselected_pool = [c for c in candidates if c["problem_id"] not in opt_ids]
    unselected_explained = _explain_unselected(
        unselected_pool,
        selected=opt_selected_sorted,
        budget_inr=budget,
        crew_capacity=crew_capacity,
        ward_cap_inr=ward_cap_inr,
        max_repairs_per_ward=max_repairs_per_ward,
    )

    verified_count = sum(1 for c in candidates if c["cost_status"] == "verified_municipal_estimate")
    illustrative_count = sum(1 for c in candidates if c["cost_status"] == "illustrative_planning_estimate")

    return {
        "city": city,
        "empty": False,
        "empty_reason": None,
        "generated_at": utc_now_iso(),
        "requires_municipal_approval": True,
        "approval_notice": (
            "Optimization output is a decision-support recommendation only. Municipal engineering approval "
            "and verified cost estimates are required before issuing actual work orders."
        ),
        "cost_disclaimer": (
            "Only candidates with verified municipal estimates reflect validated figures; illustrative planning "
            "estimates do not represent actual contract costs or guaranteed financial savings."
        ),
        "solver": {
            "library": "PuLP 2.9.0",
            "method": solver_method,
            "status": solver_status,
            "solve_seconds": solve_s,
        },
        "constraints": {
            "budget_inr": budget,
            "crews": crew_count,
            "working_days": days,
            "crew_capacity": crew_capacity,
            "ward_budget_cap_pct": ward_budget_cap_pct,
            "ward_cap_inr": ward_cap_inr,
            "max_repairs_per_ward": max_repairs_per_ward,
            "include_non_infrastructure": include_non_infrastructure,
            "require_verified_costs": require_verified_costs,
        },
        "candidate_stats": {
            "total_eligible_candidates": len(candidates),
            "verified_estimate_candidates": verified_count,
            "illustrative_estimate_candidates": illustrative_count,
            "missing_estimate_candidates": len(missing_estimates),
        },
        "infeasibility_notes": infeasibility_notes,
        "comparison": {
            "optimized": _summarize_allocation(opt_selected_sorted, budget_inr=budget, crew_capacity=crew_capacity),
            "highest_risk_first": _summarize_allocation(hrf_selected, budget_inr=budget, crew_capacity=crew_capacity),
            "first_come_first_served": _summarize_allocation(fcfs_selected, budget_inr=budget, crew_capacity=crew_capacity),
        },
        "selected": opt_selected_sorted,
        "unselected_high_risk": (unselected_explained + missing_estimates)[:30],
        "missing_estimate_items": missing_estimates[:30],
    }


def export_work_package_csv(result: dict[str, Any]) -> str:
    """Serialize selected and unselected work-package items cleanly with formula neutralization."""
    buf = io.StringIO()
    fields = [
        "selection_status",
        "problem_id",
        "ward",
        "category",
        "top_subcategory",
        "risk_tier",
        "current_risk_score",
        "expected_risk_reduction",
        "estimated_cost_inr",
        "estimated_crew_days",
        "cost_status",
        "evidence_confidence_level",
        "source_ids",
        "exclusion_or_approval_note",
    ]
    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for row in result.get("selected", []):
        writer.writerow(
            {
                "selection_status": "SELECTED_PENDING_APPROVAL",
                "problem_id": sanitize_csv_cell(row["problem_id"]),
                "ward": sanitize_csv_cell(row["ward"]),
                "category": sanitize_csv_cell(row["category"]),
                "top_subcategory": sanitize_csv_cell(row.get("top_subcategory") or ""),
                "risk_tier": sanitize_csv_cell(row.get("risk_tier") or ""),
                "current_risk_score": row["current_risk_score"],
                "expected_risk_reduction": row["expected_risk_reduction"],
                "estimated_cost_inr": row["estimated_cost_inr"],
                "estimated_crew_days": row["estimated_crew_days"],
                "cost_status": sanitize_csv_cell(row["cost_status"]),
                "evidence_confidence_level": sanitize_csv_cell(row["evidence_confidence"]["level"]),
                "source_ids": sanitize_csv_cell(", ".join(row["source_provenance"].get("source_ids") or [])),
                "exclusion_or_approval_note": "Requires municipal engineering approval",
            }
        )
    for row in result.get("unselected_high_risk", []):
        writer.writerow(
            {
                "selection_status": "UNSELECTED",
                "problem_id": sanitize_csv_cell(row["problem_id"]),
                "ward": sanitize_csv_cell(row["ward"]),
                "category": sanitize_csv_cell(row["category"]),
                "top_subcategory": sanitize_csv_cell(row.get("top_subcategory") or ""),
                "risk_tier": sanitize_csv_cell(row.get("risk_tier") or ""),
                "current_risk_score": row["current_risk_score"],
                "expected_risk_reduction": row["expected_risk_reduction"],
                "estimated_cost_inr": row.get("estimated_cost_inr") if row.get("estimated_cost_inr") is not None else "",
                "estimated_crew_days": row.get("estimated_crew_days") if row.get("estimated_crew_days") is not None else "",
                "cost_status": sanitize_csv_cell(row["cost_status"]),
                "evidence_confidence_level": sanitize_csv_cell(row["evidence_confidence"]["level"]),
                "source_ids": sanitize_csv_cell(", ".join(row["source_provenance"].get("source_ids") or [])),
                "exclusion_or_approval_note": sanitize_csv_cell(row.get("exclusion_reason") or ""),
            }
        )
    return buf.getvalue()
