"""F4 — Silent Ward Detector.

For each zone: risk percentile (mean base priority of its assets) vs complaint
percentile (citizen reports per asset). Q = max(0, riskPct - complaintPct).
Zones with Q > 0.25 are silent: high risk, few complaints.
"""
from __future__ import annotations

SILENT_THRESHOLD = 0.25


def percentile_ranks(values: dict[str, float]) -> dict[str, float]:
    """Rank-based percentile in [0, 1]; ties share the average rank."""
    keys = sorted(values, key=lambda k: values[k])
    n = len(keys)
    if n <= 1:
        return {k: 0.0 for k in keys}
    out: dict[str, float] = {}
    i = 0
    while i < n:
        j = i
        while j + 1 < n and values[keys[j + 1]] == values[keys[i]]:
            j += 1
        r = (i + j) / 2 / (n - 1)
        for k in keys[i:j + 1]:
            out[k] = round(r, 4)
        i = j + 1
    return out


def equity(zone_risk: dict[str, float], zone_complaints: dict[str, float]) -> dict[str, dict]:
    rp = percentile_ranks(zone_risk)
    cp = percentile_ranks(zone_complaints)
    res = {}
    for z in zone_risk:
        q = max(0.0, rp[z] - cp[z])
        res[z] = {"risk_pct": rp[z], "complaint_pct": cp[z], "Q": round(q, 4), "silent": q > SILENT_THRESHOLD}
    return res
