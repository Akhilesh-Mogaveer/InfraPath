"""F6 — Cost-of-delay curves.

Condition decays per asset type. On top of that, a monsoon overlap term
compounds expected damage: a blocked drain backs water into upstream reaches
and the road above, so each further day of delay costs more than the last.
"""
from __future__ import annotations

from .constants import DETERIORATION_PER_DAY

# Escalation of expected damage per type when delay overlaps heavy rain.
MONSOON_ACCEL = {"drain": 1.4, "road_flood": 0.5, "road": 0.15, "water": 0.12, "building": 0.1, "streetlight": 0.02}


def accel_key(a: dict) -> str:
    if a["type"] == "road" and a.get("flood_zone"):
        return "road_flood"
    return a["type"]


def condition_after(a: dict, days: float, monsoon: bool) -> float:
    rate = DETERIORATION_PER_DAY[a["type"]]
    if monsoon and a["type"] in ("drain", "road"):
        # silt and water damage accelerate: loss grows super-linearly with delay
        loss = rate * days * (1 + days / 20)
    else:
        loss = rate * days
    return max(0.0, a["condition"] - loss)


def escalation(a: dict, days: float, monsoon: bool) -> float:
    overlap = 1.0 if monsoon else 0.3
    return 1 + MONSOON_ACCEL[accel_key(a)] * overlap * (days / 30) ** 1.5
