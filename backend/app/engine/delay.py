"""F6 — Cost-of-delay projection.

A transparent assumption, not a flood model. Each asset type has a daily risk-growth
rate (app/config/monsoon.json). When heavy rain is forecast for the asset's zone, drains
and flood-prone roads grow at rate × (1 + D). The projected Priority index is

    index(t) = min(100, index(0) × (1 + rate × multiplier × t))

and the condition index falls by the type's daily loss rate × the same multiplier.
"""
from __future__ import annotations

from .monsoon import CONFIG, sensitivity_key


def growth_rate(a: dict) -> float:
    return float(CONFIG["risk_growth_per_day"][a["type"]])


def rain_multiplier(a: dict, D: float, rain_active: bool) -> float:
    if rain_active and sensitivity_key(a) in CONFIG["rain_growth_types"]:
        return 1 + D
    return 1.0


def project(a: dict, index0: float, D: float, rain_active: bool, days: int = 60) -> list[dict]:
    rate = growth_rate(a)
    m = rain_multiplier(a, D, rain_active)
    loss = float(CONFIG["condition_loss_per_day"][a["type"]])
    out = []
    for t in range(days + 1):
        idx = min(100.0, index0 * (1 + rate * m * t))
        out.append({"day": t, "index": round(idx, 1),
                    "condition": round(max(0.0, a["condition"] - loss * m * t), 1)})
    return out


def assumption(a: dict, D: float, rain_active: bool) -> dict:
    rate = growth_rate(a)
    m = rain_multiplier(a, D, rain_active)
    return {"rate_per_day": rate, "multiplier": round(m, 3), "effective_rate": round(rate * m, 4),
            "rain_applies": m > 1}
