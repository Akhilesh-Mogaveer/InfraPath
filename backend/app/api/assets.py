"""Member 1 Geospatial Asset Matching API routes."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from shapely.geometry import Point

from app.engine.geo import to_m
from app.schemas.asset import AssetCandidateOut, AssetMatchRequest, AssetMatchResponse

router = APIRouter(prefix="/api/assets", tags=["Member 1 - Asset Matching"])


def _get_engine():
    from app.main import E

    return E()


@router.post("/match", response_model=AssetMatchResponse)
def match_asset(body: AssetMatchRequest):
    """Resolve coordinates and issue category/type to compatible infrastructure assets."""
    e = _get_engine()
    resolver = e.m1.build_resolver()
    ward_known = e.zone_of(Point(*to_m(body.longitude, body.latitude))) is not None
    try:
        res = resolver.resolve(
            latitude=body.latitude,
            longitude=body.longitude,
            infrastructure_type=body.infrastructure_type,
            issue_category=body.issue_category,
            gps_accuracy_m=body.gps_accuracy_m,
            ward_known=ward_known,
            max_candidates=body.max_candidates,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return AssetMatchResponse(
        matched_asset_id=res.matched_asset_id,
        distance_m=res.distance_m,
        match_confidence=res.match_confidence,
        matching_status=res.matching_status,
        radius_used_m=res.radius_used_m,
        infrastructure_type=res.infrastructure_type,
        should_create_provisional=res.should_create_provisional,
        candidate_assets=[
            AssetCandidateOut(
                asset_id=c.asset_id,
                asset_type=c.asset_type,
                latitude=c.latitude,
                longitude=c.longitude,
                ward_id=c.ward_id,
                infrastructure_condition=c.infrastructure_condition,
                asset_status=c.asset_status,
                distance_m=c.distance_m,
                confidence=c.confidence,
            )
            for c in res.candidate_assets
        ],
        explanation=res.explanation,
    )
