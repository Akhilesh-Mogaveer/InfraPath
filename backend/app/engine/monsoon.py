"""F6 — Monsoon trigger: rain sensitivity, delay risk D and the forecast summary.

Pure functions over plain dicts. The settings live in app/config/monsoon.json so a
ward engineer can change a sensitivity or the default threshold without touching code.

    D = s × min(1, max3dayRain / (2 × threshold))      when max3dayRain ≥ threshold
    D = s × 0.1 × (max3dayRain / threshold)             otherwise

s is the asset's rain sensitivity (drain 1.0, flood-prone road 0.7, other road 0.3,
building 0.2, water line 0.2, streetlight 0.05).
"""
from __future__ import annotations

import json
from pathlib import Path

CONFIG_PATH = Path(__file__).resolve().parents[1] / "config" / "monsoon.json"
CONFIG: dict = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))

DEFAULT_THRESHOLD_MM = float(CONFIG["rain_threshold_mm_default"])
SIMULATED_MM: list[float] = [float(x) for x in CONFIG["simulated_forecast_mm"]]
CACHE_SECONDS = int(CONFIG["forecast_cache_minutes"]) * 60
FORECAST_DAYS = int(CONFIG["forecast_days"])
ESCALATION_MIN_SENSITIVITY = float(CONFIG["escalation_min_sensitivity"])
SENSITIVITY_LABEL = {
    "drain": "drain reach", "road_flood": "road in a flood-prone zone", "road": "road segment",
    "building": "public building", "water": "water line", "streetlight": "streetlight",
}


def sensitivity_key(a: dict) -> str:
    if a["type"] == "road" and a.get("flood_zone"):
        return "road_flood"
    return a["type"]


def rain_sensitivity(a: dict) -> float:
    return float(CONFIG["rain_sensitivity"][sensitivity_key(a)])


def delay_risk(a: dict, max_mm: float, threshold: float) -> tuple[float, str]:
    """D in [0, 1] and the sentence that explains it."""
    s = rain_sensitivity(a)
    t = max(1.0, float(threshold))
    mm = max(0.0, float(max_mm or 0))
    who = SENSITIVITY_LABEL[sensitivity_key(a)]
    if mm >= t:
        ratio = min(1.0, mm / (2 * t))
        d = s * ratio
        why = (f"{mm:.0f} mm forecast is over the {t:.0f} mm threshold: sensitivity {s:g} ({who}) "
               f"× min(1, {mm:.0f} ÷ {2 * t:.0f}) = {d:.2f}")
    else:
        k = float(CONFIG["below_threshold_scale"])
        d = s * k * (mm / t)
        why = (f"{mm:.0f} mm forecast is under the {t:.0f} mm threshold: sensitivity {s:g} ({who}) "
               f"× {k:g} × {mm:.0f} ÷ {t:.0f} = {d:.2f}")
    return round(d, 4), why


def is_escalation_candidate(a: dict) -> bool:
    """Only drains and low-lying roads are escalated by heavy rain; a streetlight never is."""
    return rain_sensitivity(a) >= ESCALATION_MIN_SENSITIVITY


def summarize_days(days: list[dict], threshold: float) -> dict:
    mx = max(days, key=lambda d: d["mm"]) if days else None
    return {
        "days": days, "max_mm": mx["mm"] if mx else 0.0, "max_day": mx["day"] if mx else None,
        "active": bool(mx and mx["mm"] >= threshold),
    }


def summarize(zone_forecasts: dict[str, dict], zone_names: dict[str, str], threshold: float) -> dict:
    """City summary plus one entry per zone. Each zone forecast is {"days": [...], "source": str}."""
    zones = {}
    for z, f in zone_forecasts.items():
        zones[z] = {**summarize_days(f["days"], threshold), "source": f["source"], "name": zone_names.get(z, z),
                    "fetched_at": f.get("fetched_at")}
    # City row: the wettest zone on each day, so the banner never understates a local downpour.
    by_date: dict[str, dict] = {}
    for zf in zones.values():
        for d in zf["days"]:
            cur = by_date.get(d["date"])
            if cur is None or d["mm"] > cur["mm"]:
                by_date[d["date"]] = {**d, "zone": zf["name"]}
    days = [by_date[k] for k in sorted(by_date)]
    sources = {zf["source"] for zf in zones.values()} or {"unavailable"}
    source = sources.pop() if len(sources) == 1 else ("cached" if "unavailable" not in sources else "partial")
    note = None
    if source == "unavailable":
        note = "Forecast unavailable. D uses 0 mm until the next successful fetch."
    elif source == "partial":
        missing = [zf["name"] for zf in zones.values() if zf["source"] == "unavailable"]
        note = f"Forecast unavailable for {', '.join(missing)}; those zones use 0 mm."
    elif source == "cached":
        note = "Live forecast unreachable; showing the last cached forecast."
    return {"source": source, "threshold": float(threshold), **summarize_days(days, threshold),
            "zones": zones, "note": note}
