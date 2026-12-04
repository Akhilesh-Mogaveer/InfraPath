"""F3 — Cross-asset risk score with per-factor contributions and a deterministic reason line.

    Priority = PoF × CoF × (1 + w_e·E) × (1 + w_d·D) × min(1.25, 1 + w_q·Q)

PoF and CoF are on a 1-5 scale. E, D and Q are in [0, 1]. Contributions are the
share of log(Priority) each factor accounts for, so they always sum to 100 %
and multiply back to the exact score.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from .constants import (
    RAIN_SENSITIVITY, ROAD_CLASS_LABEL, SENSITIVE_RADIUS_M, TYPE_CRITICALITY, risk_class,
)

DEFAULT_WEIGHTS = {
    "safety": 1.0,           # scales the weight of nearby hospitals/schools/markets in CoF
    "flood": 1.0,            # w_d
    "evidence": 0.6,         # w_e
    "equity": 0.5,           # w_q
    "cost_efficiency": 0.0,  # optimizer: preference for cheaper jobs at equal value
}

SENSITIVE_WEIGHT = {"hospital": 1.0, "school": 0.85, "market": 0.7}
SENSITIVE_LABEL = {"hospital": "a hospital", "school": "a school", "market": "a market"}

CURRENT_YEAR = 2026

# The equity boost can lift an asset by at most 25 %: it corrects for silence, it never
# outweighs condition or consequence.
EQUITY_CAP = 1.25


def rain_sensitivity(a: dict) -> float:
    t = a["type"]
    if t == "road":
        return RAIN_SENSITIVITY["road_flood"] if a.get("flood_zone") else RAIN_SENSITIVITY["road"]
    return RAIN_SENSITIVITY[t]


def pof_parts(a: dict, condition: float | None = None, extra_days: float = 0) -> dict[str, float]:
    cond = a["condition"] if condition is None else condition
    age = max(0, CURRENT_YEAR - a["install_year"])
    life = a["design_life_years"]
    return {
        "condition": max(0.0, min(1.0, (100 - cond) / 100)),
        "age": min(1.5, age / life) / 1.5,
        "inspection": min(1.0, (a["last_inspection_days"] + extra_days) / 730),
        "failures": min(1.0, a["past_failures"] / 5),
    }


POF_W = {"condition": 0.5, "age": 0.2, "inspection": 0.15, "failures": 0.15}


def pof(a: dict, condition: float | None = None, extra_days: float = 0) -> tuple[float, dict]:
    parts = pof_parts(a, condition, extra_days)
    raw = sum(POF_W[k] * v for k, v in parts.items())
    return 1 + 4 * raw, parts


def sensitive_proximity(a: dict) -> tuple[float, str | None, float | None, str | None]:
    """Strongest sensitive facility within 200 m: (score, kind, distance, name)."""
    best = (0.0, None, None, None)
    for kind, w in SENSITIVE_WEIGHT.items():
        d = a.get(f"near_{kind}_m")
        if d is None or d > SENSITIVE_RADIUS_M:
            continue
        s = w * (1 - 0.5 * d / SENSITIVE_RADIUS_M)
        if s > best[0]:
            best = (s, kind, d, a.get(f"near_{kind}_name"))
    return best


def cof(a: dict, weights: dict) -> tuple[float, dict]:
    sens, kind, dist, name = sensitive_proximity(a)
    parts = {
        "usage": a.get("usage", 0.4),
        "sensitive": sens,
        "flood_zone": 1.0 if a.get("flood_zone") else 0.0,
        "criticality": TYPE_CRITICALITY[a["type"]],
    }
    # Exposure (usage, nearby facilities, flood zone) is a weighted mean; asset-type
    # criticality scales it, so a dead pole never outranks a blocked drain in the same spot.
    # The safety weight scales the facility term without renormalising, so raising it can only raise CoF.
    w = {"usage": 0.4, "sensitive": 0.33 * weights.get("safety", 1.0), "flood_zone": 0.27}
    exposure = min(1.0, sum(w[k] * parts[k] for k in w))
    raw = exposure * (0.1 + 0.9 * parts["criticality"])
    return 1 + 4 * raw, {**parts, "exposure": round(exposure, 4), "_kind": kind, "_dist": dist, "_name": name}


def delay_risk(a: dict, rain: dict) -> float:
    """D in [0, 1]: monsoon / delay risk. Heavy-rain forecast raises D by the asset's rain sensitivity."""
    s = rain_sensitivity(a)
    if rain.get("active"):
        return s
    ratio = min(1.0, (rain.get("max_mm") or 0) / max(1.0, rain.get("threshold", 25)))
    return round(0.25 * s * ratio, 4)


@dataclass
class Score:
    priority: float
    pof: float
    cof: float
    E: float
    D: float
    Q: float
    contributions: dict[str, float] = field(default_factory=dict)
    pof_parts: dict = field(default_factory=dict)
    cof_parts: dict = field(default_factory=dict)

    @property
    def risk_class(self) -> int:
        return risk_class(self.priority)


def score(a: dict, weights: dict, E: float, D: float, Q: float, condition: float | None = None,
          extra_days: float = 0) -> Score:
    p, pp = pof(a, condition, extra_days)
    c, cp = cof(a, weights)
    fe = 1 + weights["evidence"] * E
    fd = 1 + weights["flood"] * D
    fq = min(EQUITY_CAP, 1 + weights["equity"] * Q)
    pr = p * c * fe * fd * fq
    logs = {
        "condition": math.log(p),
        "consequence": math.log(c),
        "evidence": math.log(fe),
        "monsoon": math.log(fd),
        "equity": math.log(fq),
    }
    tot = sum(logs.values()) or 1.0
    contrib = {k: round(v / tot, 4) for k, v in logs.items()}
    return Score(round(pr, 3), round(p, 3), round(c, 3), round(E, 4), round(D, 4), round(Q, 4), contrib, pp, cp)


# ------------------------------------------------------------------ reasons

def _condition_phrase(a: dict) -> str:
    c = a["condition"]
    t = a["type"]
    severe = {
        "drain": "Severe silt build-up", "road": "Deep potholes and broken edges",
        "streetlight": "Lamp dead and pole corroded", "water": "Persistent leak on a failing main",
        "building": "Roof and structural damage",
    }
    heavy = {
        "drain": "Heavy silting", "road": "Multiple potholes", "streetlight": "Lamp failing intermittently",
        "water": "Recurring leaks", "building": "Visible structural cracking",
    }
    fair = {
        "drain": "Partial silting", "road": "Surface wear and cracking", "streetlight": "Dim lamp",
        "water": "Minor seepage", "building": "Weathering and seepage",
    }
    if c < 20:
        return severe[t]
    if c < 40:
        return heavy[t]
    if c < 60:
        return fair[t]
    age = CURRENT_YEAR - a["install_year"]
    if a["last_inspection_days"] > 365:
        return f"Not inspected for {a['last_inspection_days']} days"
    if age > a["design_life_years"]:
        return f"{age} years old against a {a['design_life_years']}-year design life"
    return "Condition fair"


def _consequence_phrase(a: dict, cp: dict) -> str:
    bits = []
    if a.get("flood_zone"):
        bits.append("flood-prone junction" if a["type"] in ("drain", "road") else "in a flood-prone area")
    if cp.get("_kind"):
        where = cp["_name"] if cp.get("_name") and cp["_name"].lower() not in ("hospital", "school", "market") else SENSITIVE_LABEL[cp["_kind"]]
        bits.append(f"{int(round(cp['_dist'] / 10) * 10)} m from {where}")
    if bits:
        s = " ".join(bits) if len(bits) == 2 and bits[0].startswith("flood-prone junction") else ", ".join(bits)
        return s
    if a["type"] == "road":
        return f"on a busy {ROAD_CLASS_LABEL.get(a.get('road_class'), 'road')}"
    return f"serves about {round(a.get('population_served', 0), -2):,} residents"


def _evidence_phrase(n_reports: int, n_strong: int, eff: float) -> str:
    if n_reports == 0:
        return "no citizen reports yet"
    if n_strong >= max(1, n_reports * 0.5):
        return f"{n_reports} corroborated report{'s' if n_reports != 1 else ''}"
    return f"{n_reports} reports, mostly low-trust ({eff:.1f} effective)"


def _monsoon_phrase(rain: dict, D: float) -> str:
    if rain.get("active"):
        return f"{rain['max_mm']:.0f} mm rain forecast {rain.get('max_day', '')}".rstrip()
    return "rain-sensitive ahead of the monsoon"


def reason(a: dict, s: Score, rain: dict, zone_name: str, n_reports: int, n_strong: int, eff: float,
           with_equity: bool = True) -> str:
    phrases = {
        "condition": _condition_phrase(a),
        "consequence": _consequence_phrase(a, s.cof_parts),
        "evidence": _evidence_phrase(n_reports, n_strong, eff),
        "monsoon": _monsoon_phrase(rain, s.D),
        "equity": f"{zone_name} reports far less than its risk suggests",
    }
    ranked = sorted(s.contributions.items(), key=lambda kv: -kv[1])
    chosen = [k for k, v in ranked[:3] if v > 0.02]
    if len(ranked) > 3 and ranked[3][1] >= 0.12:
        chosen.append(ranked[3][0])
    if not with_equity:
        chosen = [k for k in chosen if k != "equity"] or [ranked[0][0]]
    order = ["condition", "consequence", "monsoon", "evidence", "equity"]
    chosen.sort(key=order.index)
    text = ", ".join(phrases[k] for k in chosen)
    return text[:1].upper() + text[1:] + "."
