# InfraPath Member 1 Architecture (Asset Intelligence & Ward Equity)

## Overview

Member 1 owns two complementary intelligence pipelines inside the shared InfraPath platform:

1. **Module A — Asset Intelligence**: Ingests citizen infrastructure complaints, resolves them geospatially to physical infrastructure assets, detects multi-signal duplicates without discarding original submissions, assesses photographic quality and defect severity using OpenCV (with an honest fallback when no pretrained model weights are configured), computes normalized evidence trust (`T = 0.25G + 0.20I + 0.25A + 0.30C`), and consolidates reports into `MaintenanceCase` records.
2. **Module B — Silent Ward Detector**: Consumes structural F3 risk outputs and normalized complaint rates per ward, computes `SilentWardGap = RiskPercentile - ComplaintPercentile`, classifies under-reporting signals (`POTENTIAL_SILENT_WARD`, `MONITOR`, `NORMAL`, `INSUFFICIENT_DATA`), recommends proactive field inspections, and produces configurable equity adjustment factors without overwriting original F3 risk scores.

## Pipeline Flow

```mermaid
flowchart LR
    R[Citizen Report<br/>coords, GPS acc, photo, note] --> V[Validators & OpenCV Quality]
    V --> M[AssetResolverService<br/>Shapely STRtree + Radii]
    M --> D[DuplicateDetectorService<br/>pHash + Emb + Text + Geo + Time]
    V --> AI[ImageIntelligenceService<br/>YOLO or Honest OpenCV Fallback]
    M & D & AI --> T[EvidenceTrustEngine<br/>T = 0.25G + 0.20I + 0.25A + 0.30C]
    T --> CM[CaseManagerService<br/>Transactional MaintenanceCase]
    F3[Member 2 F3 Risk Engine] --> SW[SilentWardDetectorService<br/>RiskPct - ComplaintPct]
    SW --> EA[EquityAdjustmentService<br/>1.0 to 1.25 factor]
```

## Module Layout (`backend/app/`)

- `config.py`: Environment-driven configuration (`MatchingConfig`, `DuplicateConfig`, `EvidenceTrustConfig`, `SilentWardConfig`, upload/DB settings).
- `models/`: SQLAlchemy 2.0 ORM models (`Ward`, `InfrastructureAsset`, `CitizenReport`, `MaintenanceCase`, `CaseEvidence`, `WardEquityAnalysis`).
- `database/`: Transactional `DatabaseManager` and `Member1Repository` supporting SQLite (default) and PostgreSQL/PostGIS.
- `services/`: Modular business services (`report_ingestion.py`, `asset_resolver.py`, `duplicate_detector.py`, `evidence_trust.py`, `image_classifier.py`, `case_manager.py`, `silent_ward_detector.py`, `equity_adjustment.py`, `member1_sync.py`).
- `integrations/f3_risk_engine.py`: Reusable adapter connecting Member 2's F3 risk engine outputs into Module B.
- `api/`: FastAPI routers (`reports.py`, `assets.py`, `cases.py`, `evidence.py`, `ward_equity.py`) mounted alongside existing InfraPath `/api` routes in `main.py`.
- `utils/`: Geospatial distance helpers (`geospatial.py`), OpenCV preprocessing/quality/hashing (`image_processing.py`), and input sanitization (`validators.py`).
