# Cleanup log: declutter pass

What was removed, and how it was found. No feature, score or design token was removed.

## How unused code was found

- Frontend: `knip` (unused files, exports and dependencies), then a grep for each finding.
- Backend: `vulture app --min-confidence 60`. FastAPI route handlers and Pydantic fields are reported as unused because they are only called through decorators; those are false positives and stay. Each real finding was checked with grep across `app/` and `tests/`.
- `console.log` and commented-out code: a grep over `frontend/src` and `backend/app` found none left in app code. The only `console.log` calls are in the Playwright specs, where they report measured values.

## Removed

### Frontend

| What | Why |
|---|---|
| `src/lib/deeplink.ts` (`useFocusParam`) and its mount in `App.tsx` | Served the old header dropdown links (`?focus=`). The header is now plain links, so nothing produced those URLs. |
| `.deeplink-flash` keyframes and rules in `index.css` | Only used by the hook above. |
| `data-focus` attributes in Planner, Policy and the asset panel, and the `focus` prop of `Section` and `Fold` | Targets for the deep-link hook. |
| `RiskScale` (`components/RiskBadge.tsx`) | Not rendered anywhere. |
| `fixed()` and `RISK_TEXT` (`lib/format.ts`) | Not used. |
| `@fontsource/ibm-plex-mono` dependency | Never imported. The design system uses IBM Plex Sans with tabular figures. |
| Grey zone border layer (`zones-line`) and the `borders` source | Map noise (spec item 5). The silent-ward outline and hatch stay, and other zones keep their name labels. |
| `QueueRow` and `REASON_MIN` exports | Now module-private (still used inside their own files). |
| Briefing type chips, contribution legend and keyboard hint; cascade tag and contribution bar on queue rows; Silent ward tag on Planner rows; the visible solver line | Moved rather than deleted. See "Moved" below. |

### Backend

| What | Why |
|---|---|
| `_internal_borders()` and `Engine.borders_fc` (`core.py`), `borders` in `/api/map/layers` | The map no longer draws zone dividers. |
| `pois` in `/api/map/layers` | The frontend never read it. Facility names still reach the UI through scoring and reasons. |
| `ASSET_TYPES`, `TYPE_CATEGORY` (`engine/constants.py`) | Not referenced. |
| `_fwd`, `_inv` (`engine/geo.py`) | Superseded by `geom_to_m` and `geom_to_ll`. |
| `SeededSeverity` (`engine/severity.py`) | Not referenced. `HeuristicSeverity` is the model in use. |
| `BURST_WINDOW_MIN`, `hamming_hex` (`engine/trust.py`) | Not referenced. Duplicate checks use `is_duplicate`. |

## Moved (not removed)

- "Raised by blocked drain" moved from queue rows to the PoF breakdown in the asset panel.
- The Silent ward tag on Planner rows became a hatch swatch beside the zone name. The note above the table still explains it.
- Planner "Solved by … in x s" moved into an info tooltip next to the 2.9× figure, and into the PDF methodology page.
- The rain-banner honesty text moved into an info tooltip. "Simulated" stays visible.
- The Planner row Override button now shows on row hover or focus. It is always visible in the asset panel.

## Payload

- `/api/map/assets`: geometry is simplified to about 5 m and coordinates are rounded to 5 decimals (about 1 m). It is built once at startup and served from memory. Gzipped size fell from 270 KB to 133 KB.
- `/api/map/layers`: borders and POIs were dropped, and flood polygons are simplified the same way. It fell from 6 KB to 3 KB.
- First-load app bytes (JS, CSS, fonts and API, without basemap tiles) fell from 866 KB to 724 KB. See `docs/perf-before.json` and `docs/perf-after.json`.
- Routes were already code-split (`React.lazy` per page). PDF generation is server-only (ReportLab), so no PDF code ships to the browser.

## Not done, and why

- **Assets by viewport or zone.** The Briefing map recolours every asset when scores change (rain toggle, policy preview), and queue rows highlight assets anywhere in the city. Loading by viewport would mean refetching on every pan and losing citywide recolouring. The whole set is 133 KB gzipped and the first load is already within the target, so it stays a single request.
- **Unused exported TypeScript types** (`api.ts` interfaces knip lists). Types are erased at build time and document the API shape, so they stay.
- **`find_case(now_h)`**: vulture flags the unused parameter. It is part of a tested function's signature, so it was left alone.
