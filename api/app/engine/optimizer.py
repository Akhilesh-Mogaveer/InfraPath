"""F5 — Budget and crew work-package optimizer.

0/1 knapsack with two constraints (rupees, crew-days):
    max Σ value_j x_j   s.t.  Σ cost_j x_j ≤ budget,  Σ crew_j x_j ≤ crews × days
value_j = priority_j × riskReduction_j × (medianCost / cost_j) ^ w_cost
Exact solve via PuLP (CBC, or HiGHS when CBC is missing) with a 3 s limit; greedy
value-per-rupee fallback otherwise. Reported "risk removed" is always the plain
Σ priority × riskReduction so it is comparable with first-come-first-served.
"""
from __future__ import annotations

import statistics
import time
from dataclasses import dataclass


@dataclass
class Job:
    id: str
    priority: float
    risk_reduction: float
    cost: int
    crew_days: float
    first_report_age_h: float | None = None  # for FCFS ordering
    forced: bool = False

    @property
    def risk_removed(self) -> float:
        return self.priority * self.risk_reduction


def _values(jobs: list[Job], w_cost: float) -> dict[str, float]:
    med = statistics.median([j.cost for j in jobs]) if jobs else 1
    return {j.id: j.risk_removed * (med / max(1, j.cost)) ** w_cost for j in jobs}


def greedy(jobs: list[Job], budget: int, crew_cap: float, w_cost: float = 0.0) -> list[str]:
    vals = _values(jobs, w_cost)
    chosen, spent, crew = [], 0, 0.0
    order = sorted(jobs, key=lambda j: (not j.forced, -vals[j.id] / max(1, j.cost)))
    for j in order:
        if spent + j.cost <= budget and crew + j.crew_days <= crew_cap:
            chosen.append(j.id)
            spent += j.cost
            crew += j.crew_days
    return chosen


def _binary(pulp, prob, name):
    # PuLP >= 4 creates variables through the problem; older versions use LpVariable directly.
    if hasattr(prob, "add_variable"):
        return prob.add_variable(name, cat="Binary")
    return pulp.LpVariable(name, cat="Binary")


def solve(jobs: list[Job], budget: int, crew_cap: float, w_cost: float = 0.0, time_limit: float = 3.0):
    """Returns (selected ids, method, seconds)."""
    t0 = time.perf_counter()
    try:
        import pulp

        vals = _values(jobs, w_cost)
        prob = pulp.LpProblem("work_package", pulp.LpMaximize)
        x = {j.id: _binary(pulp, prob, f"x_{i}") for i, j in enumerate(jobs)}
        prob += pulp.lpSum(vals[j.id] * x[j.id] for j in jobs)
        prob += pulp.lpSum(j.cost * x[j.id] for j in jobs) <= budget
        prob += pulp.lpSum(j.crew_days * x[j.id] for j in jobs) <= crew_cap
        forced_cost = sum(j.cost for j in jobs if j.forced)
        forced_crew = sum(j.crew_days for j in jobs if j.forced)
        if forced_cost <= budget and forced_crew <= crew_cap:
            for j in jobs:
                if j.forced:
                    prob += x[j.id] == 1
        solver = None
        avail = pulp.listSolvers(onlyAvailable=True)
        if "PULP_CBC_CMD" in avail:
            solver, name = pulp.PULP_CBC_CMD(msg=False, timeLimit=time_limit), "exact (MILP, CBC)"
        elif "HiGHS" in avail:
            solver, name = pulp.HiGHS(msg=False, timeLimit=time_limit), "exact (MILP, HiGHS)"
        if solver is None:
            raise RuntimeError("no MILP solver available")
        prob.solve(solver)
        el = time.perf_counter() - t0
        status = pulp.LpStatus[prob.status]
        if status not in ("Optimal",) or el > time_limit + 0.5:
            raise RuntimeError(f"solver status {status}")
        chosen = [j.id for j in jobs if (x[j.id].value() or 0) > 0.5]
        return chosen, name, round(el, 3)
    except Exception:  # noqa: BLE001
        chosen = greedy(jobs, budget, crew_cap, w_cost)
        return chosen, "greedy priority-per-rupee (fallback)", round(time.perf_counter() - t0, 3)


def fcfs(jobs: list[Job], budget: int, crew_cap: float) -> list[str]:
    """First-come-first-served: complaints in order of first report, until the money runs out."""
    reported = [j for j in jobs if j.first_report_age_h is not None]
    order = sorted(reported, key=lambda j: -j.first_report_age_h)  # oldest complaint first
    chosen, spent, crew = [], 0, 0.0
    for j in order:
        if spent + j.cost <= budget and crew + j.crew_days <= crew_cap:
            chosen.append(j.id)
            spent += j.cost
            crew += j.crew_days
    return chosen
