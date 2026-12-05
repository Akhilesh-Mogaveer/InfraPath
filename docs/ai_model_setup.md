# AI Image Classification Setup, Evaluation & Limitations

## 1. Integrated Pretrained Model

InfraPath Member 1 integrates a pretrained **YOLOv8s** road-distress object detection model in ONNX format (`onnxruntime` CPUExecutionProvider, no PyTorch or Ultralytics runtime dependency required at inference time):

- **Model ID**: `vinothvikas1987/pothole-detection-yolov8`
- **Source URL**: https://huggingface.co/vinothvikas1987/pothole-detection-yolov8
- **Local Weights Path (excluded from Git)**: `backend/weights/road_damage_yolov8s.onnx`
- **License**:
  - Model card / weights repository: **Apache-2.0**
  - Embedded Ultralytics ONNX export metadata: **AGPL-3.0** (`https://ultralytics.com/license`) — commercial proprietary deployments should review Ultralytics licensing terms.
- **Training Data**: Road Damage Dataset (RDD) drone and dashcam road-surface imagery (including India/Japan road scenes).

## 2. Supported & Unsupported Classes

| ONNX Class ID | Raw Model Label | InfraPath Category | Notes |
|---|---|---|---|
| `0` | `Longitudinal Crack` | `road_crack` | Published mAP50 = `0.571` |
| `1` | `Transverse Crack` | `road_crack` | Published mAP50 = `0.562` |
| `2` | `Alligator Crack` | `damaged_road` | Published mAP50 = `0.671` |
| `3` | `Pothole` | `pothole` | Published mAP50 = `0.782` (strongest class) |
| `4` | `Other` | `other_damage` | Published mAP50 = `0.494` — always flagged `LOW_CONFIDENCE_REVIEW` |

### Unsupported Infrastructure Categories (Honest Fallback)

This model is trained **only on road surfaces**. It does **not** detect or classify:
- `drain_blockage`
- `streetlight_out`
- `water_leak`
- `building_damage`

When a citizen submits a non-road category (or when no model weights exist on disk), `ImageIntelligenceService` automatically routes the submission to `OpenCVFallbackClassifier`, which:
- Evaluates OpenCV image readability (resolution, Laplacian blur variance, mean brightness, contrast std, Canny edge density).
- Sets `predicted_category = "unclassified_requires_manual_review"`.
- Sets `is_fallback = True`, `verification_status = "MANUAL_VERIFICATION_REQUIRED"`, and caps fallback confidence at `<= 0.45`.

## 3. Observed Verification & Evaluation Metrics

- **Model training evaluation (`assets/results.csv`, epoch 76)**:
  - `mAP@0.5`: `0.629` (`0.62851`)
  - `mAP@0.5:0.95`: `0.345` (`0.34463`)
  - `Precision`: `0.662` (`0.66197`)
  - `Recall`: `0.583` (`0.58278`)
- **Local ONNX verification checks**:
  - Road survey scene (`oracl4/RoadDamageDetection` `val_batch2_labels.jpg`): detected `Pothole` (`conf=0.6888`, `AI_VERIFIED`) and `Alligator Crack` (`conf=0.4935`).
  - Non-road charts (`PR_curve.png`, `confusion_matrix.png`, `banner.png`): `0` detections (`LOW_CONFIDENCE_REVIEW`).
  - Close-up held-out pothole crops (`keremberke/pothole-segmentation` `test` split, `N=5`): `TP=1`, `FN=4`, `Recall=0.200`, `FlaggedForReview=5/5` — demonstrating domain shift on close-up smartphone shots and confirming the human-review gate catches uncertain/out-of-domain cases.
  - Non-road fixture (`frontend/e2e/fixtures/blocked-drain.jpg`, `drain_blockage`): routed cleanly to `OpenCVFallbackClassifier` (`MANUAL_VERIFICATION_REQUIRED`).

## 4. Configuration (Windows PowerShell)

Weights are excluded from Git via `.gitignore` (`backend/weights/`, `*.onnx`, `*.pt`).

```powershell
# Optional: override ONNX weights path
$env:INFRAPATH_ONNX_WEIGHTS = "C:\Users\amuly\OneDrive\Desktop\InfraPath\InfraPath\backend\weights\road_damage_yolov8s.onnx"

# Optional: use PyTorch Ultralytics .pt weights instead (requires `pip install ultralytics`)
$env:INFRAPATH_YOLO_WEIGHTS = "C:\path\to\weights.pt"
```

If neither file exists locally, InfraPath starts and operates cleanly using `OpenCVFallbackClassifier`.
