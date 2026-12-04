# InfraPath

An explainable maintenance queue for Mangaluru. It turns citizen photos and incomplete asset records into a ranked, budget-fitted repair plan that a commissioner can defend in a council meeting.

It covers roads, drains, water lines, streetlights and public buildings in eight demo zones: Pumpwell, Kankanady, Hampankatta, Kodialbail, Kudroli, Urwa, Bikarnakatte and Kottara.

> Demo data: OSM geography + synthetic condition records. The zones are demo zones, not official ward boundaries.

## Run it

You need Python 3.11+ and Node 20+.

```bash
# one-time setup
python -m venv backend/.venv
backend/.venv/Scripts/pip install -r backend/requirements.lock  # exact versions; requirements.txt has ranges. macOS/Linux: backend/.venv/bin/pip
npm install && npm --prefix frontend install

# start the backend API (port 8000) and the frontend (port 5173)
npm run dev          # or: make dev
```

Open <http://localhost:5173>. The app opens straight into the Briefing. The database seeds itself on first start, and **Demo → Reset** (press `D`) restores it.

| Command | What it does |
|---|---|
| `npm run dev` / `make dev` | Backend + frontend, with hot reload |
| `make test` / `npm test` | Engine and API tests (pytest) |
| `npm run e2e` | Playwright: the full demo script, and screenshots written to `docs/screens/` |
| `make seed` | Rebuild `data/seed/` from OSM + the synthetic layer (seed 42) |
| `make fetch` | Re-download OSM geography (needs network; the output is committed) |
| `docker compose up` | PostGIS + backend + frontend in containers |

**Database.** SQLite by default (`data/infrapath.db`, no install). Set `DATABASE_URL=postgresql+psycopg://…` to use PostGIS; Docker Compose does this for you.

**Severity model.** The app works with no ML model at all. To use a YOLOv8 pothole model, `pip install ultralytics` and set `INFRAPATH_YOLO_WEIGHTS=/path/to/weights.pt`.

## Architecture

```mermaid
flowchart LR
  subgraph Citizen["Citizen (mobile)"]
    R["/report<br/>photo, pin, category"]
    T["/track/:caseId"]
  end
  subgraph Web["Frontend: React, MapLibre, TanStack Query"]
    B[Briefing<br/>map + ranked queue]
    P[Work package]
    Q[Equity]
    L[Policy and ledger]
  end
  subgraph API["Backend: FastAPI"]
    S[Snapping +<br/>clustering]
    TR[Trust engine]
    SC[Risk score +<br/>reasons]
    EQ[Silent-ward<br/>detector]
    D[Delay curves +<br/>monsoon trigger]
    O[Knapsack<br/>CBC / greedy]
    PDF[Justification PDF<br/>ReportLab]
  end
  DB[(SQLite or PostGIS<br/>reports, cases, policy,<br/>overrides, packages)]
  SEED[/data/seed<br/>OSM GeoJSON + synthetic layer/]
  OM[(Open-Meteo<br/>3-day rain, cached 30 min)]
  R --> S --> TR --> SC
  B & P & Q & L --> API
  SEED --> SC
  OM --> D --> SC
  EQ --> SC
  SC --> O --> PDF
  API <--> DB
```

The engine (`backend/app/engine/`) is pure Python with no web dependencies: `snapping.py`, `trust.py`, `scoring.py`, `equity.py`, `delay.py`, `optimizer.py` and `severity.py`. `backend/app/core.py` holds the state and recomputes the whole city (about 7,900 assets) in about 150 ms whenever a report, policy, override or forecast changes. `/api/queue` is served from that snapshot in a few milliseconds.

## The formula

```
Priority = PoF × CoF × (1 + w_e·E) × (1 + w_d·D) × min(1.25, 1 + w_q·Q)
```

| Term | Range | Built from |
|---|---|---|
| **PoF**, likelihood of failure | 1–5 | condition, age against design life, days since inspection, past failures |
| **CoF**, consequence of failure | 1–5 | usage (road class or population served), hospital, school or market within 200 m, flood zone, asset-type criticality |
| **E**, citizen evidence | 0–1 | `1 − exp(−Σtrust / 3)`. Volume saturates, so 50 spam reports cannot beat one verified severe defect |
| **D**, delay and monsoon risk | 0–1 | rain sensitivity (drain 1.0, flood-zone road 0.7, road 0.3, building 0.2, streetlight 0.05) when the forecast is 25 mm/day or more |
| **Q**, equity boost | 0–1 | `max(0, risk percentile − complaint percentile)` for the zone, where risk is the mean PoF × CoF (so neither complaints nor the weather move it). Continuous: every zone with Q > 0 gets a boost, capped at ×1.25. Above 0.25 the zone is labelled a silent ward |

Each report's trust is a weighted sum of GPS accuracy, a photo that is present and not a duplicate (perceptual hash), severity-model confidence, reporter history and time consistency. Every component is shown in the asset panel.

Every ranked item shows a five-part contribution bar: each factor's share of log(Priority), which adds to exactly 100 %. It also shows a reason line generated from fixed templates, never an LLM.

The **work package** is a 0/1 knapsack: maximise Σ priority × risk reduction, subject to cost ≤ budget, crew-days ≤ crews × days, and no zone taking more than a set share of the budget (40 % by default, set in the Planner). CBC solves it exactly with a 3 s limit, with greedy as the fallback. The page compares the result with first-come-first-served on the same budget; the multiplier is computed, never hardcoded.

## Demo script (about 3 minutes)

1. Open the **Briefing**. Demo mode starts on the simulated monsoon forecast, so the rain banner is up and D-14 leads the queue.
2. Switch to **Citizen**. Submit a blocked-drain photo at Pumpwell. It snaps to **D-14**, joins its case (12 reports), and shows the rank and the reason.
3. Back on the Briefing, open **D-14**: the "Why this, why now" panel, with factor bars and the arithmetic.
4. Press `D` and turn **Simulate heavy rain** off: the Kottara road segment R-1890 leads. Turn it back on: drains climb the queue with a 200 ms reorder and D-14 returns to #1. Drag D-14's delay slider to 15 days and watch it turn Severe on the map.
5. **Equity**: Kudroli is hatched as a silent ward on the map and labelled on the scatter.
6. **Work package**: ₹15 lakh, 4 crews, 7 days, at most 40 % in any one zone. Jobs are numbered on the map in package order, and the multiplier over FCFS is computed.
7. The ledger already holds one override (a Hampankatta road "Moved up for Dasara procession route", approved by the Commissioner). Open another job and move it to rank 2: a reason of at least 15 characters and an approver are required. On **Policy & ledger**, drag a weight to see how many jobs would change rank before you save.
8. **Export justification PDF**: a multi-page council document (cover, package table, factor breakdown, override ledger, methodology).
9. **Demo → Reset** restores everything in about a second.

`npm run e2e` runs exactly this script against a running app.

## Keyboard

In the queue, `↑` and `↓` move between items, `Enter` opens the panel, and `Esc` closes it. `D` toggles the demo panel.

## Repository

```
backend/          FastAPI app, scoring engine, ReportLab PDF, pytest suite
  app/engine/     pure scoring modules
  app/seed/       build.py: OSM + synthetic layer -> data/seed
  tests/          engine, story and API tests
  requirements.txt / requirements.lock
frontend/         React + TypeScript + Vite + Tailwind + MapLibre
  src/pages/      Briefing, Work package, Equity, Policy, citizen Report and Track
  src/components/ map, queue, asset panel, charts
  e2e/            Playwright demo script
data/seed/        committed GeoJSON and reports (the app never calls Overpass at runtime)
data/scripts/     fetch_osm.py
docs/screens/     screenshots for the pitch deck
scripts/          run-backend.mjs (cross-platform launcher used by npm run dev)
DECISIONS.md      every assumption made while building
docs/             architecture, asset matching, evidence trust, silent ward & F3 integration docs
```

## Member 1 — Asset Intelligence & Ward Equity

- **Module A (Asset Intelligence)**: Citizen report validation and safe image storage, Shapely `STRtree` geospatial asset resolver (`road` 30 m, `drain` 100 m, `streetlight` 150 m, `water` 50 m, `building` footprint/15 m), multi-signal duplicate detection (pHash + OpenCV HSV/edge embeddings + text + geo + time), pretrained `YOLOv8s-ONNX` road-distress classifier (`onnxruntime`, weights outside Git in `backend/weights/`) with honest OpenCV quality fallback (`MANUAL_VERIFICATION_REQUIRED` for non-road categories or missing weights), Evidence Trust Engine (`T = 0.25G + 0.20I + 0.25A + 0.30C`), and transactional `MaintenanceCase` consolidation (`CitizenReport -> MaintenanceCase -> InfrastructureAsset`).
- **Module B (Silent Ward Detector)**: Groups Member 2's F3 structural risk outputs by ward, normalizes complaint activity, calculates `SilentWardGap = RiskPercentile - ComplaintPercentile`, classifies `POTENTIAL_SILENT_WARD` / `MONITOR` / `NORMAL` / `INSUFFICIENT_DATA` with field inspection recommendations, and computes configurable equity adjustment factors without overwriting original F3 scores.
- **Documentation**: See [docs/architecture.md](docs/architecture.md), [docs/ai_model_setup.md](docs/ai_model_setup.md), [docs/asset_matching.md](docs/asset_matching.md), [docs/evidence_trust.md](docs/evidence_trust.md), [docs/silent_ward_detection.md](docs/silent_ward_detection.md), [docs/f3_integration.md](docs/f3_integration.md), and [backend/README.md](backend/README.md).

Map data © OpenStreetMap contributors (ODbL). Basemap © OpenFreeMap / OpenMapTiles.
