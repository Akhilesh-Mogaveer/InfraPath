"""Photo severity models.

`SeverityModel` is the interface. The default heuristic never blocks and needs
no weights. A YOLOv8 pothole model is used only if `ultralytics` is installed
and INFRAPATH_YOLO_WEIGHTS points at a local .pt file.
"""
from __future__ import annotations

import io
import os
from typing import Protocol

from .constants import CATEGORY_SEVERITY


class SeverityModel(Protocol):
    name: str

    def predict(self, image: bytes | None, category: str) -> tuple[float, float]:
        """Return (severity 1-5, confidence 0-1)."""


def dhash(image: bytes) -> str | None:
    """64-bit difference hash, robust to resizing and recompression."""
    try:
        from PIL import Image

        im = Image.open(io.BytesIO(image)).convert("L").resize((9, 8))
        px = list(im.tobytes())
        bits = 0
        for r in range(8):
            for c in range(8):
                bits = (bits << 1) | (1 if px[r * 9 + c] > px[r * 9 + c + 1] else 0)
        return f"{bits:016x}"
    except Exception:  # noqa: BLE001
        return None


class SeededSeverity:
    name = "category-seeded"

    def predict(self, image, category):
        return CATEGORY_SEVERITY.get(category, 3.0), 0.5


class HeuristicSeverity:
    """Edge density and dark-region share nudge the category baseline.

    Potholes, silt and cracks produce strong local contrast; a clean, uniform
    surface produces little. This is a weak signal and its confidence says so.
    """

    name = "heuristic (edge density)"

    def predict(self, image, category):
        base = CATEGORY_SEVERITY.get(category, 3.0)
        if not image:
            return base, 0.5
        try:
            from PIL import Image, ImageFilter, ImageStat

            im = Image.open(io.BytesIO(image)).convert("L")
            im.thumbnail((256, 256))
            edges = im.filter(ImageFilter.FIND_EDGES)
            edge_density = ImageStat.Stat(edges).mean[0] / 255
            hist = im.histogram()
            dark = sum(hist[:60]) / max(1, sum(hist))
            sev = base + (edge_density - 0.08) * 8 + (dark - 0.15) * 2
            sev = max(1.0, min(5.0, sev))
            return round(sev, 2), 0.62
        except Exception:  # noqa: BLE001
            return base, 0.5


class YoloPotholeSeverity:
    name = "YOLOv8 pothole"

    def __init__(self, weights: str):
        from ultralytics import YOLO  # type: ignore

        self.model = YOLO(weights)
        self.fallback = HeuristicSeverity()

    def predict(self, image, category):
        if category != "pothole" or not image:
            return self.fallback.predict(image, category)
        from PIL import Image

        res = self.model(Image.open(io.BytesIO(image)), verbose=False)[0]
        if not len(res.boxes):
            return 1.5, 0.6
        conf = float(res.boxes.conf.max())
        area = float((res.boxes.xywhn[:, 2] * res.boxes.xywhn[:, 3]).sum())
        return round(min(5.0, 2 + area * 12), 2), round(conf, 2)


def load_model() -> SeverityModel:
    w = os.environ.get("INFRAPATH_YOLO_WEIGHTS")
    if w and os.path.exists(w):
        try:
            return YoloPotholeSeverity(w)
        except Exception:  # noqa: BLE001
            pass
    return HeuristicSeverity()
