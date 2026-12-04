# F3 and F6 status

Owner: F3 (cross-asset risk score, "Why this, why now") and F6 (monsoon trigger, cost-of-delay simulator).
Other members' features (F1/F2 evidence, F4 equity, F5 optimizer, F7 ledger) are only consumed, not changed.

Asset type names: the code uses short keys (`road`, `drain`, `streetlight`, `water`, `building`). The checklist names
(`road_segment`, `drain_reach`, `streetlight`, `water_line`, `building`) are accepted as aliases by the API.

## Audit before changes

| # | Item | Status | Where (file · function) | Gap |
|---|------|--------|-------------------------|-----|
| F3.1 | Product formula, deterministic, pure module | Done | `backend/app/engine/scoring.py` · `score` | Equity term carries F4's cap of 1.25; kept as F4 owns it. No web or DB imports. |
| F3.2 | PoF and CoF sub-factors with value and contribution | Partial | `scoring.py` · `pof_parts`, `pof`, `cof` | PoF lacks damage severity; CoF lacks population served; sub-factors store values only, not contributions. |
| F3.3 | All five types scored, in the queue, type filter chips | Partial | `core.py` · `Engine.recompute`; `frontend/src/pages/Briefing.tsx` | All five types are seeded and queued (300 roads, 139 drains, 142 lights, 82 water, 8 buildings); no chips above the queue. |
| F3.4 | Drain-to-road cascade (+0.5 PoF within 30 m) | Missing | — | — |
| F3.5 | 0–100 Priority index headline, bands on 0–100 everywhere | Missing | `constants.py` · `risk_class` uses raw priority | — |
| F3.6 | Contribution bar and template reason from top 3; optional rephrase off by default | Partial | `scoring.py` · `reason`; `ContribBar.tsx` | Reason sometimes adds a 4th factor. No rephrase layer exists, so nothing can change numbers. |
| F3.7 | Weights from versioned policy; queue re-sorts | Done | `core.py` · `Engine.policy`, `recompute`; `main.py` · `put_policy` | — |
| F3.8 | pytest: RD-025 vs DR-014, cascade, index bounds, weight re-rank | Partial | `backend/tests/test_scoring.py` | Formula tests exist; the four named tests do not. |
| F6.1 | Open-Meteo per-zone centroids, 30 min cache, graceful fallback | Partial | `core.py` · `weather`, `_fetch_weather` | One city point; falls back to cache then empty, but no per-zone forecast and no per-asset assignment. |
| F6.2 | Threshold in policy, editable on Policy screen | Missing | `core.py` · `RAIN_THRESHOLD_MM` constant | — |
| F6.3 | Rain sensitivity config file and the D formula, stored with explanation | Partial | `constants.py` · `RAIN_SENSITIVITY`; `scoring.py` · `delay_risk` | Sensitivities in code, not a config file; D = sensitivity when active, else 0.25 × s × ratio; no explanation stored. |
| F6.4 | Banner with counts, "View escalated" filter, rain tag on rows | Partial | `Briefing.parts.tsx` · `RainBanner` | Banner exists; counts every queued drain; no filter, no row tag. |
| F6.5 | Demo toggle with preset forecast, animated reorder, "Simulated forecast" | Partial | `DemoPanel.tsx`; `core.py` · `SIMULATED_RAIN` | Preset is 18/41/27; banner says "Simulated forecast (demo)" on the right only. |
| F6.6 | Simulator: slider, Day 0/15/30 readouts, SVG chart, live map recolour, config-driven growth | Partial | `DelaySimulator.tsx`; `engine/delay.py` | Slider, chart and recolour exist; no fixed readouts; growth is a super-linear curve with constants in code. |
| F6.7 | Honesty labels under simulator and banner | Missing | — | — |
| F6.8 | API: /weather, /assets/{id}/simulate?days=, /queue?type=&escalated=true, PUT /policy threshold, POST /demo/rain | Partial | `main.py` | `escalated` filter and threshold missing. |
| F6.9 | pytest: drain escalates, streetlight barely moves, D small below threshold, day30 ≥ day15 ≥ day0, offline fallback | Missing | — | — |

## After changes

| # | Item | Status | Where (file · function) |
|---|------|--------|-------------------------|
| F3.1 | Product formula, deterministic, pure module | Done | `backend/app/engine/scoring.py` · `score`, `priority_from_terms`. Imports only `constants`. Equity term keeps F4's 1.25 cap. |
| F3.2 | PoF and CoF sub-factors with value and contribution | Done | `scoring.py` · `pof_parts`, `pof_factors`, `cof`, `cof_factors`; damage severity from F1/F2 photo severity in `core.py` · `recompute`. API: `GET /assets/{id}/explain` → `factors`. UI: `AssetPanel.tsx` · `SubFactors`. |
| F3.3 | All five types scored and queued, type chips | Done | `core.py` · `recompute` (all five queued); `main.py` · `queue` (`type=` accepts long and short names, returns `type_counts`); `Briefing.tsx` · `TypeChips`. |
| F3.4 | Drain-to-road cascade | Done | `core.py` · `_load_static` (30 m pairs), `recompute` (bonus); `scoring.py` · `pof(cascade=)`, `pof_factors` ("Raised by blocked drain D-xx"); queue tag in `Queue.tsx`. |
| F3.5 | 0–100 Priority index headline, bands on 0–100 everywhere | Done | `scoring.py` · `max_priority`, `priority_index`, `Score.risk_class`; `RiskBadge.tsx` (queue, panel "55 / 100 · High", Planner, citizen result, tracker); map label; PDF table. Raw formula line under the headline in `AssetPanel.tsx`. |
| F3.6 | Contribution bar and template reason from top 3; optional rephrase off by default | Done | `scoring.py` · `reason` (exactly the top three factors); `ContribBar.tsx`. There is no rephrase layer, so no text path can change a number. |
| F3.7 | Weights from versioned policy; queue re-sorts | Done | `core.py` · `policy`, `recompute`; `main.py` · `put_policy`. |
| F3.8 | pytest | Done | `backend/tests/test_f3.py`: RD-025 vs DR-014, cascade (pure and city), sub-factors sum, index bounds, bands, all types queued, weight change re-ranks, reason length. |
| F6.1 | Per-zone Open-Meteo, 30 min cache, fallback | Done | `core.py` · `forecast`, `_fetch_zones`, `_read_forecast_cache`, `_refresh_forecast`; `engine/monsoon.py` · `summarize`. Each asset uses its zone's forecast. |
| F6.2 | Threshold in policy, editable on Policy screen | Done | `scoring.py` · `DEFAULT_WEIGHTS["rain_threshold_mm"]`; `main.py` · `PolicyIn`, `PreviewIn`; `Policy.tsx` slider with helper line. Versioned like the weights. |
| F6.3 | Sensitivity config and D formula with stored explanation | Done | `backend/app/config/monsoon.json`; `engine/monsoon.py` · `delay_risk` returns D and its sentence; stored in `Snapshot.d_why`, shown in the panel. |
| F6.4 | Banner, "View escalated", rain tag | Done | `Briefing.parts.tsx` · `RainBanner`; `main.py` · `summary` (`escalated`, `drains_escalated`, `roads_escalated`); `Queue.tsx` · `RainTag`. Streetlights excluded by `monsoon.is_escalation_candidate`. |
| F6.5 | Demo toggle with preset, animated reorder, "Simulated forecast" | Done | `DemoPanel.tsx`; preset 18 / 41 / 33 in `monsoon.json`; banner opens "Simulated forecast:"; `Queue.tsx` 200 ms layout animation. |
| F6.6 | Simulator: slider, Day 0/15/30 readouts, SVG chart, live map recolour, config-driven growth | Done | `DelaySimulator.tsx`; `engine/delay.py` · `project`, `assumption`; `CityMap.tsx` recolours and relabels the asset as the slider moves. |
| F6.7 | Honesty labels | Done | `main.py` · `SIM_LABEL` under the simulator; "Rainfall forecast, not a flood prediction." under the banner. |
| F6.8 | API | Done | `GET /api/weather`, `GET /api/assets/{id}/simulate?days=`, `GET /api/queue?type=&escalated=true`, `PUT /api/policy` (with `rain_threshold_mm`), `POST /api/demo/rain {on}`. |
| F6.9 | pytest | Done | `backend/tests/test_f6.py`: D formula above and below threshold, drain escalates and streetlight does not, threshold from policy, simulator day 30 ≥ 15 ≥ 0, offline fallback (stale memory, disk cache, nothing), API contract. |

## Verification

- `pytest`: 52 passed (37 earlier tests and 15 new ones).
- Playwright `frontend/e2e/f3_f6.spec.ts` passes. With the live forecast D-14 is rank 2; after "Simulate heavy rain" it is rank 1. The banner reads "Simulated forecast: Heavy rain forecast · 41 mm Sat · 188 assets escalated (139 drains, 49 low-lying roads)". D-14's index is 55 on day 0, 92 (Severe) on day 15 and 100 on day 30, and its map label follows the slider. Screenshots are in `docs/screens/f3_f6/`.
- The original `frontend/e2e/demo.spec.ts` still passes. Its "queue stays visible beside the panel" check now asks for the 4th row instead of the 6th, because the type chips and tags make rows taller.
- The production build is clean.
