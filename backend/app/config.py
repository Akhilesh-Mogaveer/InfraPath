"""Environment-based configuration for Member 1 (Asset Intelligence & Ward Equity)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_UPLOAD_DIR = REPO_ROOT / "data" / "uploads"
DEFAULT_DB_URL = f"sqlite:///{(REPO_ROOT / 'data' / 'infrapath.db').as_posix()}"


def _float_env(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    return float(raw)


def _int_env(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    return int(raw)


@dataclass(frozen=True)
class MatchingConfig:
    """Configurable geospatial matching radii (metres) and ambiguity thresholds."""

    road_radius_m: float = field(default_factory=lambda: _float_env("INFRAPATH_MATCH_ROAD_RADIUS_M", 30.0))
    drain_radius_m: float = field(default_factory=lambda: _float_env("INFRAPATH_MATCH_DRAIN_RADIUS_M", 100.0))
    streetlight_radius_m: float = field(default_factory=lambda: _float_env("INFRAPATH_MATCH_STREETLIGHT_RADIUS_M", 150.0))
    water_radius_m: float = field(default_factory=lambda: _float_env("INFRAPATH_MATCH_WATER_RADIUS_M", 50.0))
    building_slack_m: float = field(default_factory=lambda: _float_env("INFRAPATH_MATCH_BUILDING_SLACK_M", 15.0))
    ambiguity_margin_m: float = field(default_factory=lambda: _float_env("INFRAPATH_MATCH_AMBIGUITY_MARGIN_M", 8.0))
    ambiguity_conf_gap: float = field(default_factory=lambda: _float_env("INFRAPATH_MATCH_AMBIGUITY_CONF_GAP", 0.12))
    provisional_max_gps_accuracy_m: float = field(default_factory=lambda: _float_env("INFRAPATH_PROVISIONAL_MAX_GPS_M", 50.0))

    def radius_for_type(self, asset_type: str) -> float:
        return {
            "road": self.road_radius_m,
            "drain": self.drain_radius_m,
            "streetlight": self.streetlight_radius_m,
            "water": self.water_radius_m,
            "building": self.building_slack_m,
        }.get(asset_type, 50.0)


@dataclass(frozen=True)
class DuplicateConfig:
    """Configurable windows and thresholds for multi-signal duplicate detection."""

    case_window_hours: float = field(default_factory=lambda: _float_env("INFRAPATH_CASE_WINDOW_HOURS", 30.0 * 24.0))
    duplicate_window_hours: float = field(default_factory=lambda: _float_env("INFRAPATH_DUP_WINDOW_HOURS", 72.0))
    phash_max_hamming: int = field(default_factory=lambda: _int_env("INFRAPATH_DUP_PHASH_HAMMING", 6))
    image_sim_threshold: float = field(default_factory=lambda: _float_env("INFRAPATH_DUP_IMAGE_SIM", 0.88))
    text_sim_threshold: float = field(default_factory=lambda: _float_env("INFRAPATH_DUP_TEXT_SIM", 0.72))
    geo_proximity_m: float = field(default_factory=lambda: _float_env("INFRAPATH_DUP_GEO_M", 35.0))
    combined_threshold: float = field(default_factory=lambda: _float_env("INFRAPATH_DUP_COMBINED_THRESHOLD", 0.65))


@dataclass(frozen=True)
class EvidenceTrustConfig:
    """Configurable weights for T = 0.25G + 0.20I + 0.25A + 0.30C."""

    w_gps: float = field(default_factory=lambda: _float_env("INFRAPATH_TRUST_W_GPS", 0.25))
    w_image: float = field(default_factory=lambda: _float_env("INFRAPATH_TRUST_W_IMAGE", 0.20))
    w_ai: float = field(default_factory=lambda: _float_env("INFRAPATH_TRUST_W_AI", 0.25))
    w_corroboration: float = field(default_factory=lambda: _float_env("INFRAPATH_TRUST_W_CORROB", 0.30))
    max_gps_accuracy_m: float = field(default_factory=lambda: _float_env("INFRAPATH_TRUST_MAX_GPS_M", 100.0))
    ideal_gps_accuracy_m: float = field(default_factory=lambda: _float_env("INFRAPATH_TRUST_IDEAL_GPS_M", 10.0))
    corroboration_saturation_k: float = field(default_factory=lambda: _float_env("INFRAPATH_TRUST_CORROB_K", 3.0))


@dataclass(frozen=True)
class SilentWardConfig:
    """Configurable thresholds for Module B Silent Ward Detector & Equity Adjustment."""

    silent_gap_threshold_pct: float = field(default_factory=lambda: _float_env("INFRAPATH_SILENT_GAP_PCT", 25.0))
    monitor_gap_threshold_pct: float = field(default_factory=lambda: _float_env("INFRAPATH_MONITOR_GAP_PCT", 10.0))
    min_assets_for_analysis: int = field(default_factory=lambda: _int_env("INFRAPATH_MIN_WARD_ASSETS", 5))
    high_risk_score_threshold: float = field(default_factory=lambda: _float_env("INFRAPATH_HIGH_RISK_THRESHOLD", 25.0))
    high_risk_condition_threshold: float = field(default_factory=lambda: _float_env("INFRAPATH_HIGH_RISK_COND", 30.0))
    equity_weight: float = field(default_factory=lambda: _float_env("INFRAPATH_EQUITY_WEIGHT", 0.5))
    equity_max_factor: float = field(default_factory=lambda: _float_env("INFRAPATH_EQUITY_MAX_FACTOR", 1.25))


@dataclass(frozen=True)
class Settings:
    database_url: str = field(default_factory=lambda: os.environ.get("DATABASE_URL") or DEFAULT_DB_URL)
    upload_dir: Path = field(default_factory=lambda: Path(os.environ.get("INFRAPATH_UPLOAD_DIR", str(DEFAULT_UPLOAD_DIR))))
    max_upload_bytes: int = field(default_factory=lambda: _int_env("INFRAPATH_MAX_UPLOAD_BYTES", 12 * 1024 * 1024))
    allowed_image_formats: tuple[str, ...] = ("JPEG", "PNG", "WEBP")
    allowed_extensions: tuple[str, ...] = (".jpg", ".jpeg", ".png", ".webp")
    yolo_weights_path: str | None = field(default_factory=lambda: os.environ.get("INFRAPATH_YOLO_WEIGHTS"))
    onnx_weights_path: str | None = field(
        default_factory=lambda: os.environ.get("INFRAPATH_ONNX_WEIGHTS")
        or (
            str(BACKEND_DIR / "weights" / "road_damage_yolov8s.onnx")
            if (BACKEND_DIR / "weights" / "road_damage_yolov8s.onnx").exists()
            else None
        )
    )
    matching: MatchingConfig = field(default_factory=MatchingConfig)
    duplicates: DuplicateConfig = field(default_factory=DuplicateConfig)
    trust: EvidenceTrustConfig = field(default_factory=EvidenceTrustConfig)
    silent_ward: SilentWardConfig = field(default_factory=SilentWardConfig)


def get_settings() -> Settings:
    return Settings()
