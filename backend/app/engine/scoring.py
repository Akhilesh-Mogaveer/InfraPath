"""F3 — Cross-asset risk score with per-factor contributions and a deterministic reason line.

    Priority = PoF × CoF × (1 + w_e·E) × (1 + w_d·D) × min(1.25, 1 + w_q·Q)

PoF and CoF are on a 1-5 scale. E, D and Q are in [0, 1]. The equity term carries F4's
cap of 1.25. Priority index = Priority ÷ theoretical maximum × 100, rounded, so it is
always 0-100 and risk bands read the same under any weights.

Contributions are each factor's share of log(Priority), so they sum to 100 % and multiply
back to the exact score. PoF and CoF sub-factors are additive points on their 1-5 scale.
This module has no web or database imports.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from .constants import ROAD_CLASS_LABEL, SENSITIVE_RADIUS_M, TYPE_CRITICALITY, TYPE_LABEL, risk_class

DEFAULT_WEIGHTS = {
    "safety": 1.0,           # scales the weight of nearby hospitals/schools/markets in CoF
    "flood": 1.0,            # w_d
    "evidence": 0.6,         # w_e
    "equity": 0.5,           # w_q
    "cost_efficiency": 0.0,  # optimizer: preference for cheaper jobs at equal value
    "rain_threshold_mm": 25.0,  # F6: heavy-rain trigger, mm/day
}

SENSITIVE_WEIGHT = {"hospital": 1.0, "school": 0.85, "market": 0.7}
SENSITIVE_LABEL = {"hospital": "a hospital", "school": "a school", "market": "a market"}

CURRENT_YEAR = 2026

# The equity boost can lift an asset by at most 25 %: it corrects for silence, it never
# outweighs condition or consequence.
EQUITY_CAP = 1.25

# Drain-to-road cascade: a failing drain (PoF >= 4) floods the road beside it.
CASCADE_POF = 4.0
CASCADE_BONUS = 0.5
CASCADE_RADIUS_M = 30.0

POF_W = {"condition": 0.4, "severity": 0.15, "age": 0.15, "inspection": 0.15, "failures": 0.15}
POF_LABEL = {"condition": "Condition index", "severity": "Damage severity", "age": "Age against design life",
             "inspection": "Days since inspection", "failures": "Past failures"}
COF_W = {"importance": 0.3, "population": 0.15, "sensitive": 0.3, "flood_zone": 0.25}
COF_LABEL = {"importance": "Road class / asset importance", "population": "Population served",
             "sensitive": "School, hospital or market within 200 m", "flood_zone": "Flood-prone zone",
             "criticality": "Asset-type criticality"}
POPULATION_FULL = 20000


def max_priority(weights: dict) -> float:
    """Theoretical maximum: PoF = CoF = 5 and E = D = Q = 1."""
    return 25 * (1 + weights["evidence"]) * (1 + weights["flood"]) * min(EQUITY_CAP, 1 + weights["equity"])


def priority_index(priority: float, weights: dict) -> int:
    return int(round(max(0.0, min(100.0, 100 * priority / max_priority(weights)))))


def priority_from_terms(pof_v: float, cof_v: float, E: float, D: float, Q: float, weights: dict) -> float:
    return (pof_v * cof_v * (1 + weights["evidence"] * E) * (1 + weights["flood"] * D)
            * min(EQUITY_CAP, 1 + weights["equity"] * Q))


def pof_parts(a: dict, condition: float | None = None, extra_days: float = 0,
              severity: float | None = None) -> dict[str, float]:
    cond = a["condition"] if condition is None else condition
    age = max(0, CURRENT_YEAR - a["install_year"])
    life = a["design_life_years"]
    cond_part = max(0.0, min(1.0, (100 - cond) / 100))
    return {
        "condition": cond_part,
        # Photo-assessed severity (1-5) from citizen reports when there is one; otherwise
        # the condition survey is the only damage evidence.
        "severity": max(0.0, min(1.0, (severity - 1) / 4)) if severity is not None else cond_part,
        "age": min(1.5, age / life) / 1.5,
        "inspection": min(1.0, (a["last_inspection_days"] + extra_days) / 730),
        "failures": min(1.0, a["past_failures"] / 5),
    }


def pof(a: dict, condition: float | None = None, extra_days: float = 0, severity: float | None = None,
        cascade: tuple[float, str] | None = None) -> tuple[float, dict]:
    parts = pof_parts(a, condition, extra_days, severity)
    base = 1 + 4 * sum(POF_W[k] * v for k, v in parts.items())
    if cascade:
        return min(5.0, base + cascade[0]), {**parts, "_cascade": cascade, "_base": base}
    return base, parts


def pof_factors(a: dict, parts: dict, severity: float | None, condition: float | None = None) -> list[dict]:
    cond = a["condition"] if condition is None else condition
    age = CURRENT_YEAR - a["install_year"]
    detail = {
        "condition": f"{cond:.0f} of 100",
        "severity": f"{severity:.1f} of 5 from citizen photos" if severity is not None else "inferred from condition, no photo yet",
        "age": f"{age} of {a['design_life_years']} years",
        "inspection": f"{a['last_inspection_days']} days ago",
        "failures": f"{a['past_failures']} recorded",
    }
    out = [{"key": k, "label": POF_LABEL[k], "value": round(parts[k], 3), "weight": POF_W[k],
            "points": round(4 * POF_W[k] * parts[k], 3), "detail": detail[k]} for k in POF_W]
    if parts.get("_cascade"):
        bonus, src = parts["_cascade"]
        added = min(5.0, parts["_base"] + bonus) - parts["_base"]
        out.append({"key": "cascade", "label": f"Raised by blocked drain {src}", "value": 1.0, "weight": None,
                    "points": round(added, 3), "detail": f"drain within {CASCADE_RADIUS_M:.0f} m has PoF ≥ {CASCADE_POF:.0f}"})
    return out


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
        "importance": a.get("usage", 0.4),
        "population": min(1.0, a.get("population_served", 0) / POPULATION_FULL),
        "sensitive": sens,
        "flood_zone": 1.0 if a.get("flood_zone") else 0.0,
        "criticality": TYPE_CRITICALITY[a["type"]],
    }
    # Exposure is a weighted sum capped at 1; asset-type criticality scales it, so a dead pole
    # never outranks a blocked drain in the same spot. The safety weight scales the facility
    # term without renormalising, so raising it can only raise CoF.
    w = {**COF_W, "sensitive": COF_W["sensitive"] * weights.get("safety", 1.0)}
    raw = sum(w[k] * parts[k] for k in w)
    exposure = min(1.0, raw)
    k_crit = 0.1 + 0.9 * parts["criticality"]
    return 1 + 4 * exposure * k_crit, {**parts, "exposure": round(exposure, 4), "_w": w, "_raw": raw,
                                       "_kind": kind, "_dist": dist, "_name": name}


def cof_factors(a: dict, cp: dict) -> list[dict]:
    """Additive points: each exposure item at the floor criticality (0.1), plus the lift that
    the asset's type criticality adds on top. They sum to CoF − 1."""
    w, raw, exposure = cp["_w"], cp["_raw"], cp["exposure"]
    scale = exposure / raw if raw > 0 else 0.0
    detail = {
        "importance": (f"{ROAD_CLASS_LABEL.get(a.get('road_class'), 'road')}" if a["type"] == "road"
                       else f"usage {cp['importance']:.2f}"),
        "population": f"about {round(a.get('population_served', 0), -2):,.0f} residents",
        "sensitive": (f"{cp['_dist']:.0f} m from {tidy_name(cp['_name']) or cp['_kind']}" if cp.get("_kind") else "none within 200 m"),
        "flood_zone": a.get("flood_name") or ("yes" if a.get("flood_zone") else "no"),
    }
    out = [{"key": k, "label": COF_LABEL[k], "value": round(cp[k], 3), "weight": round(w[k], 3),
            "points": round(4 * 0.1 * w[k] * cp[k] * scale, 3), "detail": detail[k]} for k in COF_W]
    out.append({"key": "criticality", "label": COF_LABEL["criticality"], "value": cp["criticality"], "weight": None,
                "points": round(4 * exposure * 0.9 * cp["criticality"], 3),
                "detail": f"{TYPE_LABEL[a['type']].lower()}, scales exposure by ×{0.1 + 0.9 * cp['criticality']:.2f}"})
    return out


@dataclass
class Score:
    priority: float
    pof: float
    cof: float
    E: float
    D: float
    Q: float
    index: int = 0
    contributions: dict[str, float] = field(default_factory=dict)
    pof_parts: dict = field(default_factory=dict)
    cof_parts: dict = field(default_factory=dict)
    severity: float | None = None

    @property
    def risk_class(self) -> int:
        # Bands are read on the 0-100 index, so they mean the same thing under any weights.
        return risk_class(self.index)

    @property
    def cascade_from(self) -> str | None:
        c = self.pof_parts.get("_cascade")
        return c[1] if c else None

    def factors(self, a: dict, condition: float | None = None) -> dict:
        return {"pof": pof_factors(a, self.pof_parts, self.severity, condition), "cof": cof_factors(a, self.cof_parts)}


def score(a: dict, weights: dict, E: float, D: float, Q: float, condition: float | None = None,
          extra_days: float = 0, severity: float | None = None, cascade: tuple[float, str] | None = None) -> Score:
    p, pp = pof(a, condition, extra_days, severity, cascade)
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
    return Score(round(pr, 3), round(p, 3), round(c, 3), round(E, 4), round(D, 4), round(Q, 4),
                 priority_index(pr, weights), contrib, pp, cp, severity)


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


_MINOR_WORDS = {"and", "of", "the", "for", "in", "on", "at", "by", "to", "de"}


def tidy_name(name: str | None) -> str | None:
    """OSM names often arrive in title case throughout ("Institute And Hospital Of ..."). Lower-case the
    short joining words after the first, leave everything else as tagged."""
    if not name:
        return name
    words = name.split(" ")
    return " ".join(w.lower() if i and w.lower() in _MINOR_WORDS else w for i, w in enumerate(words))


def _consequence_phrase(a: dict, cp: dict, short: bool = False) -> str:
    bits = []
    if a.get("flood_zone"):
        bits.append("flood-prone junction" if a["type"] in ("drain", "road") else "in a flood-prone area")
    if cp.get("_kind"):
        if short:
            bits.append(f"near {SENSITIVE_LABEL[cp['_kind']]}")
        else:
            where = cp["_name"] if cp.get("_name") and cp["_name"].lower() not in ("hospital", "school", "market") else SENSITIVE_LABEL[cp["_kind"]]
            bits.append(f"{int(round(cp['_dist'] / 10) * 10)} m from {tidy_name(where)}")
    if bits:
        s = " ".join(bits) if len(bits) == 2 and bits[0].startswith("flood-prone junction") and not short else ", ".join(bits)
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
        return f"{rain['max_mm']:.0f} mm rain forecast {rain.get('max_day') or ''}".rstrip()
    return "rain-sensitive ahead of the monsoon"


def reason(a: dict, s: Score, rain: dict, zone_name: str, n_reports: int, n_strong: int, eff: float,
           with_equity: bool = True, short: bool = False) -> str:
    """The "why" line: the top three factors by contribution. `short` is the list version: facility type
    instead of its name, and no rain clause while rain is forecast (the row's rain tag says it)."""
    phrases = {
        "condition": _condition_phrase(a),
        "consequence": _consequence_phrase(a, s.cof_parts, short),
        "evidence": _evidence_phrase(n_reports, n_strong, eff),
        "monsoon": _monsoon_phrase(rain, s.D),
        "equity": f"{zone_name} reports far less than its risk suggests",
    }
    ranked = sorted(s.contributions.items(), key=lambda kv: -kv[1])
    # The line names the top three factors by contribution, never more.
    chosen = [k for k, v in ranked[:3] if v > 0.02]
    if not with_equity:
        chosen = [k for k in chosen if k != "equity"] or [ranked[0][0]]
    order = ["condition", "consequence", "monsoon", "evidence", "equity"]
    chosen.sort(key=order.index)
    if short and rain.get("active") and len(chosen) > 1:
        chosen = [k for k in chosen if k != "monsoon"]
    text = ", ".join(phrases[k] for k in chosen)
    return text[:1].upper() + text[1:] + "."
