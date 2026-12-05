# Evidence Trust Engine (`services/evidence_trust.py`)

## Formula

Every citizen report receives an explainable evidence trust score $T \in [0, 1]$:

$$T = 0.25 G + 0.20 I + 0.25 A + 0.30 C$$

All weights are configurable via environment variables (`INFRAPATH_TRUST_W_GPS`, `INFRAPATH_TRUST_W_IMAGE`, `INFRAPATH_TRUST_W_AI`, `INFRAPATH_TRUST_W_CORROB`) and normalized if customized.

## Components

1. **GPS Reliability ($G \in [0, 1]$)** — `compute_gps_reliability()`:
   - Validates finite coordinates and rejects `(0, 0)` null island.
   - Evaluates reported `gps_accuracy_m` (1.0 at $\le 10$ m, penalized linearly up to 100 m; missing accuracy penalized to 0.35).
   - Evaluates proximity to matched asset relative to the asset type's matching radius.

2. **Image Quality ($I \in [0, 1]$)** — `compute_image_quality()`:
   - Uses OpenCV (`cv2.Laplacian`, brightness histogram, contrast standard deviation, resolution check).
   - Rejects corrupted/non-image uploads during ingestion; scores blurry, dark, overexposed, or missing photos transparently.
   - Discounts duplicate photo hashes so re-uploaded photos do not earn full quality credit.

3. **AI Confidence ($A \in [0, 1]$)** — `compute_ai_confidence()`:
   - Uses pretrained defect model confidence when available (`YOLOv8`).
   - When running in `OpenCVFallbackClassifier` mode (no pretrained weights loaded), caps fallback confidence at `0.45` and flags `MANUAL_VERIFICATION_REQUIRED` so heuristic checks never masquerade as AI certainty.
   - Supports manual engineer verification overrides.

4. **Independent Corroboration ($C \in [0, 1]$)** — `compute_independent_corroboration()`:
   - Counts prior supporting reports on the same asset and issue category using diminishing returns $1 - e^{-n_{\text{indep}} / k}$.
   - Excludes repeat submissions from the same `reporter_ref`.
   - Excludes duplicate photographs (`is_duplicate` or matching `phash`).

## Duplicate Detection (`services/duplicate_detector.py`)

Combines:
- Same asset ID or geographic proximity (`<= 35 m`)
- Matching issue category (distinct issues on the same asset remain separate cases)
- Time window (`72 h` duplicate window, `720 h` case window)
- Perceptual dHash Hamming distance + OpenCV 40-D HSV/edge embedding cosine similarity
- Token cosine + character trigram description similarity
- Reporter reference match

Original citizen reports are **always preserved** in `citizen_reports` and linked via `case_evidence`.
