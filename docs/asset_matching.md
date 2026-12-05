# Report-to-Asset Resolver (`AssetResolverService`)

## Purpose

Matches incoming citizen reports to compatible municipal infrastructure assets using Shapely `STRtree` spatial indexing and metric distance projection (`to_m`), while preventing false cross-type matches and ambiguous assignments.

## Supported Infrastructure Types & Configurable Radii

| Infrastructure Type | Issue Categories | Default Radius | Config Variable |
|---|---|---|---|
| `road` | `pothole`, `road_crack`, `damaged_road` | 30 m | `INFRAPATH_MATCH_ROAD_RADIUS_M` |
| `drain` | `drain_blockage` | 100 m | `INFRAPATH_MATCH_DRAIN_RADIUS_M` |
| `streetlight` | `streetlight_out` | 150 m (nearest pole) | `INFRAPATH_MATCH_STREETLIGHT_RADIUS_M` |
| `water` | `water_leak` | 50 m | `INFRAPATH_MATCH_WATER_RADIUS_M` |
| `building` | `building_damage` | Containing footprint / 15 m slack | `INFRAPATH_MATCH_BUILDING_SLACK_M` |

## Matching Guarantees

1. **Strict Type Compatibility**: Assets are indexed per `asset_type`. A drain complaint can never match a streetlight even if a streetlight is 1 metre away.
2. **Active Asset Filtering**: Decommissioned/retired/deleted assets are excluded.
3. **Confidence Evaluation**: Each in-radius candidate receives a normalized confidence in `[0, 1]` derived from `distance_m / radius_m` and `gps_accuracy_m`.
4. **Matching Statuses**:
   - `CONFIRMED`: Exactly one clear best candidate within radius and acceptable GPS accuracy.
   - `NEEDS_VERIFICATION`: Multiple candidates within `INFRAPATH_MATCH_AMBIGUITY_MARGIN_M` (default 8 m) or `INFRAPATH_MATCH_AMBIGUITY_CONF_GAP` (default 0.12), or coarse GPS accuracy (`> 60 m`). All top candidates are returned.
   - `NO_MATCH`: No compatible asset within radius; flagged for field verification. A provisional asset (`P-xxx`) is created **only** when the report falls inside a known ward and GPS accuracy is within `INFRAPATH_PROVISIONAL_MAX_GPS_M` (default 50 m).
