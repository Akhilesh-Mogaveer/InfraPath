import itertools

from app.engine.optimizer import Job, fcfs, greedy, solve


def jobs():
    return [Job("a", 10, 0.8, 300000, 2, 100), Job("b", 9, 0.9, 100000, 1, 900), Job("c", 8, 0.8, 120000, 1, 50),
            Job("d", 3, 0.9, 50000, 0.5, 1200), Job("e", 7, 0.7, 200000, 3, 10), Job("f", 6, 0.8, 90000, 1, None)]


def brute(js, budget, crew):
    best = 0
    for r in range(len(js) + 1):
        for comb in itertools.combinations(js, r):
            if sum(j.cost for j in comb) <= budget and sum(j.crew_days for j in comb) <= crew:
                best = max(best, sum(j.risk_removed for j in comb))
    return best


def test_exact_matches_brute_force():
    js = jobs()
    chosen, method, secs = solve(js, 400000, 4)
    by = {j.id: j for j in js}
    assert sum(by[i].cost for i in chosen) <= 400000
    assert sum(by[i].crew_days for i in chosen) <= 4
    assert abs(sum(by[i].risk_removed for i in chosen) - brute(js, 400000, 4)) < 1e-6
    assert "exact" in method and secs < 3


def test_greedy_is_feasible():
    js = jobs()
    by = {j.id: j for j in js}
    chosen = greedy(js, 400000, 4)
    assert sum(by[i].cost for i in chosen) <= 400000


def test_fcfs_takes_oldest_complaints_first():
    chosen = fcfs(jobs(), 160000, 10)
    assert chosen[0] == "d"  # oldest first report (1200 h)
    assert "f" not in chosen  # never reported


def test_forced_job_is_included():
    js = jobs()
    js[4].forced = True
    chosen, _, _ = solve(js, 400000, 4)
    assert "e" in chosen
