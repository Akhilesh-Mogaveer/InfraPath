# InfraPath Backend — Member 1 (Asset Intelligence & Ward Equity)

## Responsibilities

- **Module A (Asset Intelligence)**: Citizen report ingestion, geospatial report-to-asset resolution, multi-signal duplicate detection, OpenCV image quality & honest defect assessment, Evidence Trust Engine (`T = 0.25G + 0.20I + 0.25A + 0.30C`), and transactional consolidated maintenance case generation.
- **Module B (Silent Ward Detector)**: Ward-wise structural risk vs. normalized complaint activity, `SilentWardGap = RiskPercentile - ComplaintPercentile`, classification (`POTENTIAL_SILENT_WARD`, `MONITOR`, `NORMAL`, `INSUFFICIENT_DATA`), inspection recommendations, and F3 Risk Engine equity adjustment interface.

## Tech Stack

- **API**: FastAPI, Pydantic v2, Uvicorn
- **Geospatial**: Shapely 2 (`STRtree` spatial index + metric projection & Haversine)
- **Vision & Hashing**: OpenCV (`opencv-python-headless`), Pillow, NumPy, ONNX Runtime (`onnxruntime`, running `YOLOv8s-ONNX` road-damage weights when placed in `backend/weights/road_damage_yolov8s.onnx`, with honest OpenCV fallback)
- **Database**: SQLAlchemy 2 ORM + Core (`SQLite` by default, `PostgreSQL/PostGIS` via `DATABASE_URL`)
- **Testing**: `pytest`

## Setup & Running (Windows PowerShell)

```powershell
cd C:\Users\amuly\OneDrive\Desktop\InfraPath\InfraPath\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock
.\.venv\Scripts\python.exe -m pip install opencv-python-headless
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --reload
```

> **Synthetic vs. Verified Data**: Default startup seeds OSM geography paired with synthetic condition/complaint layers (`data_source: "synthetic_demo_seed"`, `is_synthetic_demo: true`), and `backend/data/sample_*` files are explicitly marked `SYNTHETIC DEMO DATA ONLY`. Never treat synthetic demo records as verified municipal field inspections.

Swagger UI: `http://127.0.0.1:8000/docs`  
Health Check: `http://127.0.0.1:8000/api/health`

## Key Member 1 Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/reports` | Multipart citizen report ingestion (photo + GPS + metadata) |
| `POST` | `/api/reports/json` | Structured JSON report ingestion through Member 1 pipeline |
| `GET` | `/api/reports` | Paginated citizen report listing with filters |
| `GET` | `/api/reports/{report_id}` | Single report detail (AI, matching, duplicate, trust) |
| `POST` | `/api/reports/detect-duplicates` | Multi-signal duplicate detection evaluation |
| `POST` | `/api/assets/match` | Geospatial Report-to-Asset Resolver |
| `GET` | `/api/cases` | Paginated consolidated maintenance cases |
| `GET` | `/api/cases/{case_id}` | Maintenance case detail |
| `GET` | `/api/cases/{case_id}/evidence` | Per-report Evidence Trust breakdown (`G, I, A, C`) |
| `GET` | `/api/evidence/summary` | Asset Intelligence KPI summary |
| `GET` | `/api/wards/equity-analysis` | Silent Ward Detector analysis across all wards |
| `GET` | `/api/wards/{ward_id}/equity` | Single ward Silent Ward Gap & recommendation |
| `POST` | `/api/wards/equity-adjustment` | Member 2 F3 Risk Engine integration endpoint |

### Example Request (`POST /api/assets/match`)

```json
{
  "latitude": 12.8708,
  "longitude": 74.8652,
  "issue_category": "drain_blockage",
  "gps_accuracy_m": 6.0
}
```

### Example Response (`POST /api/assets/match`)

```json
{
  "matched_asset_id": "D-14",
  "distance_m": 14.2,
  "match_confidence": 0.8765,
  "matching_status": "CONFIRMED",
  "radius_used_m": 100.0,
  "infrastructure_type": "drain",
  "should_create_provisional": false,
  "candidate_assets": [...],
  "explanation": "Confirmed match to compatible drain D-14 at 14.2 m (within 100 m radius, confidence 0.88)."
}
```

## Running Tests

```bash
cd backend
.venv/Scripts/python -m pytest -v
```
