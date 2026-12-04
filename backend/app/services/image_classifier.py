"""AI image classification and severity service with pretrained YOLOv8s ONNX road-damage model & honest OpenCV fallback."""
from __future__ import annotations

import io
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

import cv2
import numpy as np
from PIL import Image

from app.utils.image_processing import ImageQualityMetrics, analyze_image_quality, decode_image_cv2, preprocess_for_inference
from app.utils.validators import normalize_issue_category

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_ONNX_WEIGHTS = BACKEND_DIR / "weights" / "road_damage_yolov8s.onnx"

SUPPORTED_ISSUE_CATEGORIES = (
    "pothole",
    "road_crack",
    "damaged_road",
    "drain_blockage",
    "streetlight_out",
    "water_leak",
    "building_damage",
    "other_damage",
)

ROAD_DISTRESS_CATEGORIES = ("pothole", "road_crack", "damaged_road")

# Verified metadata for vinothvikas1987/pothole-detection-yolov8 (Apache-2.0 weights)
ROAD_ONNX_MODEL_INFO: dict[str, Any] = {
    "model_id": "vinothvikas1987/pothole-detection-yolov8",
    "architecture": "YOLOv8s (ONNX Runtime CPUExecutionProvider)",
    "source_url": "https://huggingface.co/vinothvikas1987/pothole-detection-yolov8",
    "weights_license": "Apache-2.0 (base Ultralytics YOLOv8 architecture carries AGPL-3.0 notice)",
    "classes": {
        0: {"raw_name": "Longitudinal Crack", "infrapath_category": "road_crack", "severity_weight": 0.55},
        1: {"raw_name": "Transverse Crack", "infrapath_category": "road_crack", "severity_weight": 0.58},
        2: {"raw_name": "Alligator Crack", "infrapath_category": "damaged_road", "severity_weight": 0.78},
        3: {"raw_name": "Pothole", "infrapath_category": "pothole", "severity_weight": 0.92},
        4: {"raw_name": "Other", "infrapath_category": "other_damage", "severity_weight": 0.45},
    },
    "supported_infrapath_categories": list(ROAD_DISTRESS_CATEGORIES),
    "unsupported_infrapath_categories": [
        "drain_blockage",
        "streetlight_out",
        "water_leak",
        "building_damage",
    ],
    "published_metrics": {
        "mAP50": 0.629,
        "mAP50_95": 0.345,
        "precision": 0.662,
        "recall": 0.583,
        "pothole_mAP50": 0.782,
    },
}


@dataclass(frozen=True)
class ImageClassificationResult:
    predicted_category: str
    confidence: float
    severity_score: float
    model_name: str
    verification_status: str
    is_fallback: bool
    preprocessing_metrics: dict[str, Any] = field(default_factory=dict)
    explanation: str = ""


class BaseImageClassifier(Protocol):
    name: str
    is_fallback: bool

    def classify(
        self,
        image_bytes: bytes | None,
        reported_category: str,
        quality: ImageQualityMetrics | None = None,
    ) -> ImageClassificationResult:
        """Predict issue category, confidence [0,1], and severity [0,1]."""


class OpenCVFallbackClassifier:
    """Honest fallback when no pretrained model covers the image/category.

    Uses OpenCV quality metrics (resolution, Laplacian blur, brightness, contrast,
    Canny edge density) to check readability and compute a conservative visual-distress
    proxy. Never fabricates AI defect classifications or high confidence.
    """

    name = "opencv-quality-fallback (no pretrained defect model)"
    is_fallback = True

    def classify(
        self,
        image_bytes: bytes | None,
        reported_category: str,
        quality: ImageQualityMetrics | None = None,
        reason_prefix: str | None = None,
    ) -> ImageClassificationResult:
        cat = normalize_issue_category(reported_category)
        metrics = quality or analyze_image_quality(image_bytes)

        if not image_bytes or not metrics.valid:
            return ImageClassificationResult(
                predicted_category="unverified_no_image" if not image_bytes else "unreadable_image",
                confidence=0.0,
                severity_score=0.5,
                model_name=self.name,
                verification_status="MANUAL_VERIFICATION_REQUIRED",
                is_fallback=True,
                preprocessing_metrics={
                    "valid": metrics.valid,
                    "reported_category": cat,
                    "issues": metrics.issues,
                    "error": metrics.error,
                },
                explanation=(
                    "No valid photograph provided; manual field verification required. "
                    "Severity defaulted to neutral baseline (0.50)."
                ),
            )

        if quality is None:
            bgr, _ = decode_image_cv2(image_bytes)
            if bgr is not None:
                preprocess_for_inference(bgr, max_dim=512)

        raw_distress = 0.35 + (metrics.edge_density * 2.2) + (metrics.dark_pixel_ratio * 0.25)
        severity = round(max(0.15, min(0.95, raw_distress)), 4)

        issue_penalty = 0.85 ** len(metrics.issues)
        conf = round(max(0.05, min(0.45, 0.45 * metrics.quality_score * issue_penalty)), 4)

        base_msg = (
            reason_prefix
            or "No pretrained vision model covers this submission; OpenCV evaluated image quality only"
        )
        return ImageClassificationResult(
            predicted_category="unclassified_requires_manual_review",
            confidence=conf,
            severity_score=severity,
            model_name=self.name,
            verification_status="MANUAL_VERIFICATION_REQUIRED",
            is_fallback=True,
            preprocessing_metrics={
                "valid": True,
                "reported_category": cat,
                "format": metrics.format_name,
                "width": metrics.width,
                "height": metrics.height,
                "blur_laplacian_var": metrics.blur_laplacian_var,
                "brightness_mean": metrics.brightness_mean,
                "contrast_std": metrics.contrast_std,
                "edge_density": metrics.edge_density,
                "quality_score": metrics.quality_score,
                "issues": metrics.issues,
            },
            explanation=(
                f"{base_msg} (quality={metrics.quality_score:.2f}, reported='{cat}'). "
                "Marked MANUAL_VERIFICATION_REQUIRED."
            ),
        )


class OnnxRoadDamageClassifier:
    """Pretrained YOLOv8s road-damage ONNX classifier (vinothvikas1987/pothole-detection-yolov8).

    Supports road distress classes only (Longitudinal Crack, Transverse Crack,
    Alligator Crack, Pothole, Other). Non-road categories (drains, streetlights,
    water lines, buildings) are honestly delegated to OpenCVFallbackClassifier
    with MANUAL_VERIFICATION_REQUIRED.
    """

    is_fallback = False

    def __init__(self, weights_path: str, conf_threshold: float = 0.25, iou_threshold: float = 0.45):
        import onnxruntime as ort

        self.weights_path = weights_path
        self.conf_threshold = conf_threshold
        self.iou_threshold = iou_threshold
        self.name = f"YOLOv8s-ONNX ({ROAD_ONNX_MODEL_INFO['model_id']})"
        self.session = ort.InferenceSession(weights_path, providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        self.output_name = self.session.get_outputs()[0].name
        self.fallback = OpenCVFallbackClassifier()

    @staticmethod
    def _letterbox(bgr: np.ndarray, size: int = 640) -> tuple[np.ndarray, float, int, int]:
        h, w = bgr.shape[:2]
        scale = min(size / max(1, h), size / max(1, w))
        nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
        resized = cv2.resize(bgr, (nw, nh), interpolation=cv2.INTER_LINEAR)
        canvas = np.full((size, size, 3), 114, dtype=np.uint8)
        pad_w = (size - nw) // 2
        pad_h = (size - nh) // 2
        canvas[pad_h : pad_h + nh, pad_w : pad_w + nw] = resized
        return canvas, scale, pad_w, pad_h

    def _run_onnx(self, bgr: np.ndarray) -> list[dict[str, Any]]:
        lb, _, _, _ = self._letterbox(bgr, 640)
        rgb = cv2.cvtColor(lb, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        blob = np.transpose(rgb, (2, 0, 1))[np.newaxis, ...]  # [1, 3, 640, 640]
        raw_out = self.session.run([self.output_name], {self.input_name: blob})[0]
        preds = raw_out[0].T  # [8400, 9] -> (cx, cy, w, h, cls0..cls4)

        cls_scores = preds[:, 4:]
        cls_ids = np.argmax(cls_scores, axis=1)
        max_scores = cls_scores[np.arange(len(preds)), cls_ids]

        mask = max_scores >= self.conf_threshold
        if not np.any(mask):
            return []

        filtered_preds = preds[mask]
        filtered_scores = max_scores[mask]
        filtered_ids = cls_ids[mask]

        boxes_xywh: list[list[float]] = []
        for cx, cy, bw, bh in filtered_preds[:, :4]:
            boxes_xywh.append([float(cx - bw / 2.0), float(cy - bh / 2.0), float(bw), float(bh)])

        indices = cv2.dnn.NMSBoxes(
            boxes_xywh,
            [float(s) for s in filtered_scores],
            self.conf_threshold,
            self.iou_threshold,
        )
        if len(indices) == 0:
            return []

        flat_idx = np.asarray(indices).flatten().tolist()
        detections: list[dict[str, Any]] = []
        cls_map = ROAD_ONNX_MODEL_INFO["classes"]
        for i in flat_idx:
            cid = int(filtered_ids[i])
            conf = float(filtered_scores[i])
            meta = cls_map.get(cid, {"raw_name": f"class_{cid}", "infrapath_category": "other_damage", "severity_weight": 0.45})
            x, y, bw, bh = boxes_xywh[i]
            area_ratio = max(0.0, min(1.0, (bw * bh) / (640.0 * 640.0)))
            detections.append(
                {
                    "class_id": cid,
                    "raw_class": meta["raw_name"],
                    "infrapath_category": meta["infrapath_category"],
                    "confidence": round(conf, 4),
                    "area_ratio": round(area_ratio, 4),
                    "severity_weight": meta["severity_weight"],
                    "bbox_xywh_640": [round(x, 1), round(y, 1), round(bw, 1), round(bh, 1)],
                }
            )
        detections.sort(key=lambda d: -d["confidence"])
        return detections

    def classify(
        self,
        image_bytes: bytes | None,
        reported_category: str,
        quality: ImageQualityMetrics | None = None,
    ) -> ImageClassificationResult:
        cat = normalize_issue_category(reported_category)
        metrics = quality or analyze_image_quality(image_bytes)
        if not image_bytes or not metrics.valid:
            return self.fallback.classify(image_bytes, cat, metrics)

        # Honest boundary: this road-damage model must NOT classify non-road infrastructure
        if cat not in ROAD_DISTRESS_CATEGORIES:
            return self.fallback.classify(
                image_bytes,
                cat,
                metrics,
                reason_prefix=(
                    f"Pretrained road-damage model ({ROAD_ONNX_MODEL_INFO['model_id']}) only supports "
                    f"road distress ({', '.join(ROAD_DISTRESS_CATEGORIES)}) and does not cover '{cat}'"
                ),
            )

        bgr, _ = decode_image_cv2(image_bytes)
        if bgr is None:
            return self.fallback.classify(image_bytes, cat, metrics)

        detections = self._run_onnx(bgr)
        if not detections:
            return ImageClassificationResult(
                predicted_category="no_road_defect_detected",
                confidence=0.25,
                severity_score=0.2,
                model_name=self.name,
                verification_status="LOW_CONFIDENCE_REVIEW",
                is_fallback=False,
                preprocessing_metrics={
                    "valid": True,
                    "reported_category": cat,
                    "quality_score": metrics.quality_score,
                    "detections_count": 0,
                    "detections": [],
                    "model_source": ROAD_ONNX_MODEL_INFO["source_url"],
                    "license": "Apache-2.0",
                },
                explanation=(
                    f"{self.name} ran on 640x640 RGB tensor and found 0 road-distress detections "
                    f"(conf >= {self.conf_threshold}). Flagged LOW_CONFIDENCE_REVIEW."
                ),
            )

        top = detections[0]
        top_conf = float(top["confidence"])
        pred_cat = str(top["infrapath_category"])
        total_area = sum(d["area_ratio"] for d in detections)
        max_weight = max(d["severity_weight"] for d in detections)
        severity = round(
            max(0.15, min(0.98, 0.35 * max_weight + min(0.45, total_area * 2.5) + min(0.18, 0.05 * len(detections)))),
            4,
        )

        # Require human review if confidence < 0.60, class is "Other" (weak mAP), category disagrees, or image quality is poor
        uncertain = (
            top["class_id"] == 4
            or top_conf < 0.60
            or pred_cat != cat
            or metrics.quality_score < 0.40
        )
        status = "LOW_CONFIDENCE_REVIEW" if uncertain else "AI_VERIFIED"

        return ImageClassificationResult(
            predicted_category=pred_cat,
            confidence=round(max(0.0, min(1.0, top_conf)), 4),
            severity_score=severity,
            model_name=self.name,
            verification_status=status,
            is_fallback=False,
            preprocessing_metrics={
                "valid": True,
                "reported_category": cat,
                "raw_predicted_class": top["raw_class"],
                "quality_score": metrics.quality_score,
                "detections_count": len(detections),
                "detections": detections[:5],
                "model_source": ROAD_ONNX_MODEL_INFO["source_url"],
                "license": "Apache-2.0",
            },
            explanation=(
                f"{self.name} detected {len(detections)} object(s); top class '{top['raw_class']}' "
                f"(-> '{pred_cat}', conf={top_conf:.2f}, total_area={total_area:.3f}). Status: {status}."
            ),
        )


class YoloImageClassifier:
    """Optional pretrained Ultralytics PyTorch (.pt) defect classifier."""

    is_fallback = False

    def __init__(self, weights_path: str):
        from ultralytics import YOLO  # type: ignore

        self.name = f"YOLOv8 ({os.path.basename(weights_path)})"
        self.model = YOLO(weights_path)
        self.fallback = OpenCVFallbackClassifier()

    def classify(
        self,
        image_bytes: bytes | None,
        reported_category: str,
        quality: ImageQualityMetrics | None = None,
    ) -> ImageClassificationResult:
        cat = normalize_issue_category(reported_category)
        metrics = quality or analyze_image_quality(image_bytes)
        if not image_bytes or not metrics.valid:
            return self.fallback.classify(image_bytes, cat, metrics)

        bgr, _ = decode_image_cv2(image_bytes)
        if bgr is None:
            return self.fallback.classify(image_bytes, cat, metrics)

        enhanced, _ = preprocess_for_inference(bgr, max_dim=640)
        rgb = enhanced[:, :, ::-1]
        res = self.model(Image.fromarray(rgb), verbose=False)[0]
        if not len(res.boxes):
            return ImageClassificationResult(
                predicted_category="no_defect_detected",
                confidence=0.35,
                severity_score=0.2,
                model_name=self.name,
                verification_status="LOW_CONFIDENCE_REVIEW",
                is_fallback=False,
                preprocessing_metrics={"quality_score": metrics.quality_score, "detections": 0},
                explanation="Pretrained YOLO model detected no bounding boxes; flagged for review.",
            )

        conf = float(res.boxes.conf.max())
        cls_idx = int(res.boxes.cls[int(res.boxes.conf.argmax())])
        names = getattr(res, "names", {}) or {}
        raw_label = str(names.get(cls_idx, cat))
        try:
            pred_cat = normalize_issue_category(raw_label)
        except ValueError:
            pred_cat = cat
        area = float((res.boxes.xywhn[:, 2] * res.boxes.xywhn[:, 3]).sum())
        severity = round(max(0.1, min(1.0, 0.25 + area * 2.2)), 4)
        uncertain = conf < 0.65 or (pred_cat != cat and cat != "other_damage") or metrics.quality_score < 0.40
        status = "LOW_CONFIDENCE_REVIEW" if uncertain else "AI_VERIFIED"
        return ImageClassificationResult(
            predicted_category=pred_cat,
            confidence=round(max(0.0, min(1.0, conf)), 4),
            severity_score=severity,
            model_name=self.name,
            verification_status=status,
            is_fallback=False,
            preprocessing_metrics={"quality_score": metrics.quality_score, "detections": int(len(res.boxes))},
            explanation=f"Pretrained model {self.name} predicted {pred_cat} with confidence {conf:.2f}.",
        )


class ImageIntelligenceService:
    """Facade combining OpenCV quality assessment and pretrained ONNX/YOLO or honest fallback."""

    def __init__(self, weights_path: str | None = None, onnx_path: str | None = None):
        self.classifier = self._load_classifier(weights_path, onnx_path)

    @staticmethod
    def _load_classifier(weights_path: str | None, onnx_path: str | None) -> BaseImageClassifier:
        # 1. Explicit PyTorch YOLO weights if requested and ultralytics is installed
        pt_path = weights_path if weights_path is not None else os.environ.get("INFRAPATH_YOLO_WEIGHTS")
        if pt_path and os.path.exists(pt_path):
            try:
                return YoloImageClassifier(pt_path)
            except Exception:  # noqa: BLE001
                pass

        # 2. Pretrained ONNX road-damage model via onnxruntime (no ultralytics dependency needed)
        # Note: if caller explicitly passed a nonexistent weights_path to test fallback, respect that when onnx_path is None
        if weights_path is not None and not os.path.exists(weights_path) and onnx_path is None:
            return OpenCVFallbackClassifier()

        resolved_onnx = onnx_path or os.environ.get("INFRAPATH_ONNX_WEIGHTS")
        if not resolved_onnx and DEFAULT_ONNX_WEIGHTS.exists():
            resolved_onnx = str(DEFAULT_ONNX_WEIGHTS)
        if resolved_onnx and os.path.exists(resolved_onnx):
            try:
                return OnnxRoadDamageClassifier(resolved_onnx)
            except Exception:  # noqa: BLE001
                pass

        return OpenCVFallbackClassifier()

    def analyze(
        self,
        image_bytes: bytes | None,
        reported_category: str,
        allowed_formats: tuple[str, ...] = ("JPEG", "PNG", "WEBP"),
    ) -> tuple[ImageQualityMetrics, ImageClassificationResult]:
        quality = analyze_image_quality(image_bytes, allowed_formats=allowed_formats)
        classification = self.classifier.classify(image_bytes, reported_category, quality=quality)
        return quality, classification
