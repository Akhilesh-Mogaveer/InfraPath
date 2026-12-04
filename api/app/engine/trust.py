"""F2 — Evidence Trust Engine.

Trust per report is a weighted sum of five components, each in [0, 1].
Case evidence saturates: E = 1 - exp(-Σtrust / 3), so volume alone cannot win.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

TRUST_WEIGHTS = {
    "gps": 0.20,       # GPS accuracy
    "photo": 0.25,     # photo present and not a duplicate (perceptual hash)
    "severity": 0.20,  # severity model's confidence that a real defect is shown
    "reporter": 0.20,  # reporter history: new vs repeat-valid vs flagged
    "time": 0.15,      # time consistency: no implausible bursts
}
EVIDENCE_SCALE = 3.0
BURST_WINDOW_MIN = 10.0
DUPLICATE_HAMMING = 6


def gps_component(accuracy_m: float | None) -> float:
    if accuracy_m is None:
        return 0.2
    if accuracy_m <= 10:
        return 1.0
    if accuracy_m >= 100:
        return 0.0
    return round(1 - (accuracy_m - 10) / 90, 3)


def photo_component(has_photo: bool, duplicate: bool) -> float:
    if not has_photo:
        return 0.0
    return 0.15 if duplicate else 1.0


def severity_component(severity: float, confidence: float) -> float:
    # Confidence that the photo shows a real defect: model confidence scaled by severity.
    return round(max(0.0, min(1.0, confidence * min(1.0, severity / 4.0))), 3)


def reporter_component(valid_reports: int, flagged: bool) -> float:
    if flagged:
        return 0.05
    if valid_reports <= 0:
        return 0.3
    return round(min(1.0, 0.55 + 0.09 * valid_reports), 3)


def time_component(others_in_burst: int, future: bool = False) -> float:
    if future:
        return 0.0
    return round(1.0 / (1.0 + 0.6 * others_in_burst), 3)


@dataclass
class TrustResult:
    components: dict[str, float]
    trust: float


def trust_score(*, accuracy_m, has_photo, duplicate, severity, confidence, valid_reports, flagged,
                others_in_burst, future=False) -> TrustResult:
    comps = {
        "gps": gps_component(accuracy_m),
        "photo": photo_component(has_photo, duplicate),
        "severity": severity_component(severity, confidence),
        "reporter": reporter_component(valid_reports, flagged),
        "time": time_component(others_in_burst, future),
    }
    t = sum(TRUST_WEIGHTS[k] * v for k, v in comps.items())
    return TrustResult(comps, round(t, 4))


def case_evidence(trusts: list[float]) -> float:
    return round(1 - math.exp(-sum(trusts) / EVIDENCE_SCALE), 4)


def hamming_hex(a: str, b: str) -> int:
    return (int(a, 16) ^ int(b, 16)).bit_count()


def is_duplicate(phash: str | None, earlier: list[int] | list[str]) -> bool:
    """earlier: previously seen hashes, as ints (fast path) or hex strings."""
    if not phash:
        return False
    h = int(phash, 16)
    return any(((h ^ (e if isinstance(e, int) else int(e, 16))).bit_count()) <= DUPLICATE_HAMMING for e in earlier)
