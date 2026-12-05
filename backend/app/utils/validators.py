"""Input validation and sanitization helpers for citizen reports and geospatial inputs."""
from __future__ import annotations

import math
import re
from datetime import datetime, timedelta, timezone

INFRASTRUCTURE_TYPE_ALIASES: dict[str, str] = {
    "road": "road",
    "roads": "road",
    "drain": "drain",
    "drains": "drain",
    "drainage": "drain",
    "drainage system": "drain",
    "water": "water",
    "water_network": "water",
    "water_networks": "water",
    "water network": "water",
    "water networks": "water",
    "water_line": "water",
    "streetlight": "streetlight",
    "streetlights": "streetlight",
    "street_light": "streetlight",
    "building": "building",
    "buildings": "building",
    "public_building": "building",
    "public_buildings": "building",
    "public building": "building",
    "public buildings": "building",
}

ISSUE_CATEGORY_ALIASES: dict[str, str] = {
    "pothole": "pothole",
    "potholes": "pothole",
    "road_crack": "road_crack",
    "road_cracks": "road_crack",
    "road cracks": "road_crack",
    "damaged_road": "damaged_road",
    "damaged_roads": "damaged_road",
    "damaged roads": "damaged_road",
    "drain_blockage": "drain_blockage",
    "blocked_drain": "drain_blockage",
    "blocked_drains": "drain_blockage",
    "blocked drains": "drain_blockage",
    "drain blockage": "drain_blockage",
    "streetlight_out": "streetlight_out",
    "damaged_streetlight": "streetlight_out",
    "damaged_streetlights": "streetlight_out",
    "damaged streetlights": "streetlight_out",
    "streetlight out": "streetlight_out",
    "water_leak": "water_leak",
    "water_leaks": "water_leak",
    "water leak": "water_leak",
    "building_damage": "building_damage",
    "building damage": "building_damage",
    "other_damage": "other_damage",
    "other": "other_damage",
    "other infrastructure damage": "other_damage",
    "other_infrastructure_damage": "other_damage",
}

CATEGORY_TO_INFRA_TYPE: dict[str, str] = {
    "pothole": "road",
    "road_crack": "road",
    "damaged_road": "road",
    "drain_blockage": "drain",
    "streetlight_out": "streetlight",
    "water_leak": "water",
    "building_damage": "building",
    "other_damage": "road",  # fallback when caller omits explicit infrastructure_type
}

# Maps extended categories back to core engine categories for scoring compatibility
CORE_CATEGORY_MAP: dict[str, str] = {
    "pothole": "pothole",
    "road_crack": "pothole",
    "damaged_road": "pothole",
    "drain_blockage": "drain_blockage",
    "streetlight_out": "streetlight_out",
    "water_leak": "water_leak",
    "building_damage": "building_damage",
    "other_damage": "pothole",
}

_TAG_RE = re.compile(r"<[^>]+>")
_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def normalize_infrastructure_type(raw: str | None) -> str | None:
    if raw is None or not str(raw).strip():
        return None
    key = str(raw).strip().lower().replace("-", "_")
    if key in INFRASTRUCTURE_TYPE_ALIASES:
        return INFRASTRUCTURE_TYPE_ALIASES[key]
    raise ValueError(f"Unsupported infrastructure type: {raw!r}")


def normalize_issue_category(raw: str) -> str:
    if not raw or not str(raw).strip():
        raise ValueError("Issue category is required")
    key = str(raw).strip().lower().replace("-", "_")
    if key in ISSUE_CATEGORY_ALIASES:
        return ISSUE_CATEGORY_ALIASES[key]
    raise ValueError(f"Unsupported issue category: {raw!r}")


def validate_coordinates(lat: float, lon: float) -> tuple[float, float]:
    if not (math.isfinite(lat) and math.isfinite(lon)):
        raise ValueError("Latitude and longitude must be finite numbers")
    if not (-90.0 <= lat <= 90.0):
        raise ValueError(f"Latitude {lat} is out of valid range [-90, 90]")
    if not (-180.0 <= lon <= 180.0):
        raise ValueError(f"Longitude {lon} is out of valid range [-180, 180]")
    if abs(lat) < 1e-6 and abs(lon) < 1e-6:
        raise ValueError("Coordinates (0, 0) are invalid (null island)")
    return float(lat), float(lon)


def validate_gps_accuracy(accuracy_m: float | None) -> float | None:
    if accuracy_m is None:
        return None
    if not math.isfinite(accuracy_m) or accuracy_m < 0.0:
        raise ValueError("GPS accuracy must be a non-negative finite number")
    if accuracy_m > 10_000.0:
        raise ValueError("GPS accuracy exceeds reasonable bounds (10,000 m)")
    return float(accuracy_m)


def sanitize_text(text: str | None, max_len: int = 500) -> str:
    if not text:
        return ""
    cleaned = _TAG_RE.sub("", str(text))
    cleaned = _CTRL_RE.sub("", cleaned).strip()
    return cleaned[:max_len]


def sanitize_identifier(raw: str | None, default: str = "anon", max_len: int = 64) -> str:
    if not raw:
        return default
    cleaned = re.sub(r"[^A-Za-z0-9_.\-]", "", str(raw).strip())
    return cleaned[:max_len] or default


def parse_timestamp(ts: datetime | str | None) -> datetime:
    if ts is None:
        return datetime.now(timezone.utc)
    if isinstance(ts, str):
        s = ts.strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
    else:
        dt = ts
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    if dt > datetime.now(timezone.utc) + timedelta(days=1):
        raise ValueError("Submission timestamp cannot be far in the future")
    return dt
