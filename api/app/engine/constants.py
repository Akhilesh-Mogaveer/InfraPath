"""Domain constants shared by the seed builder and the engine."""
from __future__ import annotations

ASSET_TYPES = ("road", "drain", "streetlight", "water", "building")

TYPE_PREFIX = {"road": "R", "drain": "D", "streetlight": "L", "water": "W", "building": "B"}

TYPE_LABEL = {
    "road": "Road segment",
    "drain": "Drain reach",
    "streetlight": "Streetlight",
    "water": "Water line",
    "building": "Public building",
}

# Citizen report category -> asset type and snapping radius (metres).
CATEGORIES = {
    "pothole": {"type": "road", "radius": 30, "label": "Pothole"},
    "drain_blockage": {"type": "drain", "radius": 100, "label": "Drain blockage"},
    "streetlight_out": {"type": "streetlight", "radius": 150, "label": "Streetlight out"},
    "water_leak": {"type": "water", "radius": 50, "label": "Water leak"},
    "building_damage": {"type": "building", "radius": 0, "label": "Building damage"},
}
TYPE_CATEGORY = {v["type"]: k for k, v in CATEGORIES.items()}

# Seeded photo-severity per category (1-5) used when no model output exists.
CATEGORY_SEVERITY = {
    "pothole": 3.0,
    "drain_blockage": 3.5,
    "streetlight_out": 2.0,
    "water_leak": 3.0,
    "building_damage": 3.0,
}

DESIGN_LIFE = {"road": 15, "drain": 30, "streetlight": 20, "water": 40, "building": 50}

# Consequence: how much a failure of this asset type matters on its own.
TYPE_CRITICALITY = {"drain": 0.9, "water": 0.8, "building": 0.8, "road": 0.85, "streetlight": 0.3}

# F6: rain sensitivity used to raise D when heavy rain is forecast.
RAIN_SENSITIVITY = {
    "drain": 1.0,
    "road_flood": 0.7,
    "road": 0.3,
    "water": 0.2,
    "building": 0.2,
    "streetlight": 0.05,
}

# Condition points lost per day without intervention (condition is 0-100, 100 = as new).
DETERIORATION_PER_DAY = {"drain": 0.30, "road": 0.22, "streetlight": 0.08, "water": 0.15, "building": 0.06}

ROAD_CLASS_USAGE = {
    "trunk": 1.0, "trunk_link": 0.9, "primary": 0.9, "primary_link": 0.8,
    "secondary": 0.75, "secondary_link": 0.7, "tertiary": 0.6, "tertiary_link": 0.55,
    "unclassified": 0.4, "residential": 0.3,
}
ROAD_CLASS_LABEL = {
    "trunk": "national highway", "trunk_link": "highway link", "primary": "arterial road",
    "primary_link": "arterial link", "secondary": "sub-arterial road", "secondary_link": "sub-arterial link",
    "tertiary": "collector road", "tertiary_link": "collector link", "unclassified": "local road",
    "residential": "residential street",
}

SENSITIVE_RADIUS_M = 200

# Queue membership: assets in poor condition (condition index below 30) or with an open citizen case.
QUEUE_CONDITION_THRESHOLD = 30

# Risk classes on the priority scale (used consistently on map, bars, badges).
RISK_BREAKS = (8.0, 16.0, 30.0, 85.0)
RISK_LABELS = ("Low", "Moderate", "Elevated", "High", "Severe")


def risk_class(priority: float) -> int:
    for i, b in enumerate(RISK_BREAKS):
        if priority < b:
            return i
    return len(RISK_BREAKS)


APPROVERS = [
    "Commissioner",
    "Superintending Engineer",
    "Executive Engineer (Roads)",
    "Executive Engineer (Drains & SWD)",
    "Assistant Executive Engineer (Ward)",
]
