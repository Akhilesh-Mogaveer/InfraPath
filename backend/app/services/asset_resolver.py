"""Module A-B: Geospatial Report-to-Asset Resolver using Shapely STRtree + accurate metric distances."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from shapely.geometry import Point, shape
from shapely.strtree import STRtree

from app.config import MatchingConfig, get_settings
from app.engine.geo import geom_to_m, to_m
from app.utils.geospatial import asset_centroid_ll, point_to_asset_distance_m
from app.utils.validators import (
    CATEGORY_TO_INFRA_TYPE,
    normalize_infrastructure_type,
    normalize_issue_category,
    validate_coordinates,
)


@dataclass(frozen=True)
class AssetCandidate:
    asset_id: str
    asset_type: str
    latitude: float
    longitude: float
    ward_id: str | None
    infrastructure_condition: float
    asset_status: str
    distance_m: float
    confidence: float


@dataclass(frozen=True)
class AssetMatchResult:
    matched_asset_id: str | None
    distance_m: float | None
    match_confidence: float
    matching_status: str  # CONFIRMED | NEEDS_VERIFICATION | NO_MATCH
    candidate_assets: list[AssetCandidate] = field(default_factory=list)
    explanation: str = ""
    radius_used_m: float = 0.0
    infrastructure_type: str = ""
    should_create_provisional: bool = False


class AssetResolverService:
    """Matches citizen reports to compatible infrastructure assets within configurable radii."""

    def __init__(self, assets: list[dict[str, Any]], config: MatchingConfig | None = None):
        self.config = config or get_settings().matching
        self.by_type: dict[str, tuple[STRtree, list[dict[str, Any]]]] = {}
        self.assets_by_id: dict[str, dict[str, Any]] = {}
        self._build_index(assets)

    def _build_index(self, assets: list[dict[str, Any]]) -> None:
        groups: dict[str, list[dict[str, Any]]] = {}
        for raw in assets:
            a = dict(raw)
            aid = a.get("id") or a.get("asset_id")
            if not aid:
                continue
            a["id"] = str(aid)
            atype = normalize_infrastructure_type(a.get("asset_type") or a.get("type"))
            a["type"] = atype
            if a.get("_geom") is None:
                if a.get("_geojson") is not None:
                    a["_geom"] = geom_to_m(shape(a["_geojson"]))
                else:
                    lat = float(a.get("latitude") if a.get("latitude") is not None else a["lat"])
                    lon = float(a.get("longitude") if a.get("longitude") is not None else a["lon"])
                    a["_geom"] = Point(*to_m(lon, lat))
            self.assets_by_id[a["id"]] = a
            groups.setdefault(atype, []).append(a)

        for atype, items in groups.items():
            self.by_type[atype] = (STRtree([item["_geom"] for item in items]), items)

    def _resolve_expected_type(
        self,
        infrastructure_type: str | None,
        issue_category: str | None,
    ) -> str:
        cat = normalize_issue_category(issue_category) if issue_category else None
        inferred = CATEGORY_TO_INFRA_TYPE.get(cat) if cat else None
        if infrastructure_type:
            explicit = normalize_infrastructure_type(infrastructure_type)
            if cat and cat != "other_damage" and inferred and explicit != inferred:
                raise ValueError(
                    f"Infrastructure type {explicit!r} conflicts with issue category {cat!r} (expected {inferred!r})"
                )
            return explicit
        if inferred:
            return inferred
        raise ValueError("Either infrastructure_type or issue_category must be provided")

    @staticmethod
    def _candidate_confidence(distance_m: float, radius_m: float, gps_accuracy_m: float | None) -> float:
        effective_radius = max(1.0, radius_m)
        dist_score = max(0.0, 1.0 - (distance_m / (effective_radius * 1.15)))
        if gps_accuracy_m is None:
            gps_factor = 0.85
        elif gps_accuracy_m <= 15.0:
            gps_factor = 1.0
        elif gps_accuracy_m >= 100.0:
            gps_factor = 0.55
        else:
            gps_factor = 1.0 - 0.45 * ((gps_accuracy_m - 15.0) / 85.0)
        return round(max(0.0, min(1.0, dist_score * gps_factor)), 4)

    def resolve(
        self,
        *,
        latitude: float,
        longitude: float,
        infrastructure_type: str | None = None,
        issue_category: str | None = None,
        gps_accuracy_m: float | None = None,
        ward_known: bool = True,
        max_candidates: int = 5,
    ) -> AssetMatchResult:
        lat, lon = validate_coordinates(latitude, longitude)
        target_type = self._resolve_expected_type(infrastructure_type, issue_category)
        radius_m = self.config.radius_for_type(target_type)

        if target_type not in self.by_type:
            return AssetMatchResult(
                matched_asset_id=None,
                distance_m=None,
                match_confidence=0.0,
                matching_status="NO_MATCH",
                candidate_assets=[],
                explanation=f"No infrastructure assets of compatible type '{target_type}' exist in the dataset.",
                radius_used_m=radius_m,
                infrastructure_type=target_type,
                should_create_provisional=bool(
                    ward_known
                    and gps_accuracy_m is not None
                    and gps_accuracy_m <= self.config.provisional_max_gps_accuracy_m
                ),
            )

        tree, items = self.by_type[target_type]
        px, py = to_m(lon, lat)
        pt = Point(px, py)

        # Query within a generous search buffer (max(radius, 50m) + 25m) to gather nearby candidates
        search_r = max(radius_m, 25.0) + 25.0
        nearby_indices = list(tree.query(pt.buffer(search_r)))
        if not nearby_indices:
            nearest_idx = int(tree.nearest(pt))
            nearest_dist = round(point_to_asset_distance_m(lat, lon, items[nearest_idx]), 2)
            can_provisional = bool(
                ward_known
                and gps_accuracy_m is not None
                and gps_accuracy_m <= self.config.provisional_max_gps_accuracy_m
            )
            return AssetMatchResult(
                matched_asset_id=None,
                distance_m=nearest_dist,
                match_confidence=0.0,
                matching_status="NO_MATCH",
                candidate_assets=[],
                explanation=(
                    f"No compatible '{target_type}' asset within {radius_m:.0f} m "
                    f"(nearest {target_type} is {nearest_dist:.1f} m away). Flagged for field verification."
                ),
                radius_used_m=radius_m,
                infrastructure_type=target_type,
                should_create_provisional=can_provisional,
            )

        in_radius: list[AssetCandidate] = []
        closest_out_of_radius: float | None = None

        for idx in nearby_indices:
            asset = items[int(idx)]
            status = str(asset.get("asset_status") or asset.get("status") or "ACTIVE").upper()
            if status in ("DECOMMISSIONED", "RETIRED", "DELETED"):
                continue

            dist = round(float(asset["_geom"].distance(pt)), 2)
            allowed_r = radius_m
            if target_type == "building" and asset["_geom"].intersects(pt):
                dist = 0.0

            if dist <= allowed_r:
                alon, alat = asset_centroid_ll(asset)
                conf = self._candidate_confidence(dist, max(allowed_r, 15.0), gps_accuracy_m)
                in_radius.append(
                    AssetCandidate(
                        asset_id=asset["id"],
                        asset_type=target_type,
                        latitude=round(alat, 6),
                        longitude=round(alon, 6),
                        ward_id=asset.get("ward_id") or asset.get("zone"),
                        infrastructure_condition=float(
                            asset.get("infrastructure_condition")
                            if asset.get("infrastructure_condition") is not None
                            else asset.get("condition", 50.0)
                        ),
                        asset_status=status,
                        distance_m=dist,
                        confidence=conf,
                    )
                )
            else:
                if closest_out_of_radius is None or dist < closest_out_of_radius:
                    closest_out_of_radius = dist

        in_radius.sort(key=lambda c: (c.distance_m, -c.confidence, c.asset_id))
        candidates = in_radius[:max_candidates]

        if not candidates:
            can_provisional = bool(
                ward_known
                and gps_accuracy_m is not None
                and gps_accuracy_m <= self.config.provisional_max_gps_accuracy_m
            )
            dist_note = (
                f"nearest {target_type} is {closest_out_of_radius:.1f} m away"
                if closest_out_of_radius is not None
                else f"no active {target_type} within {radius_m:.0f} m"
            )
            return AssetMatchResult(
                matched_asset_id=None,
                distance_m=closest_out_of_radius,
                match_confidence=0.0,
                matching_status="NO_MATCH",
                candidate_assets=[],
                explanation=(
                    f"No compatible '{target_type}' asset within {radius_m:.0f} m ({dist_note}). "
                    "Flagged for field verification."
                ),
                radius_used_m=radius_m,
                infrastructure_type=target_type,
                should_create_provisional=can_provisional,
            )

        best = candidates[0]
        # Evaluate ambiguity against 2nd-best candidate of the same compatible type
        ambiguous = False
        if len(candidates) >= 2:
            second = candidates[1]
            dist_gap = second.distance_m - best.distance_m
            conf_gap = best.confidence - second.confidence
            if dist_gap <= self.config.ambiguity_margin_m or conf_gap < self.config.ambiguity_conf_gap:
                ambiguous = True

        poor_gps = gps_accuracy_m is not None and gps_accuracy_m > 60.0

        if ambiguous:
            status = "NEEDS_VERIFICATION"
            explanation = (
                f"Multiple compatible '{target_type}' candidates within {radius_m:.0f} m "
                f"({best.asset_id} at {best.distance_m:.1f} m vs {candidates[1].asset_id} at {candidates[1].distance_m:.1f} m). "
                "Selected closest candidate pending field verification."
            )
        elif poor_gps:
            status = "NEEDS_VERIFICATION"
            explanation = (
                f"Matched {target_type} {best.asset_id} at {best.distance_m:.1f} m (within {radius_m:.0f} m), "
                f"but GPS accuracy (±{gps_accuracy_m:.0f} m) is low; flagged for verification."
            )
        else:
            status = "CONFIRMED"
            explanation = (
                f"Confirmed match to compatible {target_type} {best.asset_id} at {best.distance_m:.1f} m "
                f"(within {radius_m:.0f} m radius, confidence {best.confidence:.2f})."
            )

        return AssetMatchResult(
            matched_asset_id=best.asset_id,
            distance_m=best.distance_m,
            match_confidence=best.confidence,
            matching_status=status,
            candidate_assets=candidates,
            explanation=explanation,
            radius_used_m=radius_m,
            infrastructure_type=target_type,
            should_create_provisional=False,
        )
