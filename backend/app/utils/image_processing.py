"""OpenCV + Pillow image preprocessing, quality analysis, perceptual hashing, and lightweight embeddings."""
from __future__ import annotations

import io
import math
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError


@dataclass(frozen=True)
class ImageQualityMetrics:
    valid: bool
    format_name: str | None
    width: int
    height: int
    blur_laplacian_var: float
    brightness_mean: float
    contrast_std: float
    edge_density: float
    dark_pixel_ratio: float
    overexposed_ratio: float
    quality_score: float
    issues: list[str]
    error: str | None = None


def decode_image_cv2(raw: bytes) -> tuple[np.ndarray | None, str | None]:
    """Safely decode raw image bytes into a BGR OpenCV ndarray and validate format via Pillow."""
    if not raw:
        return None, "Empty image payload"
    try:
        with Image.open(io.BytesIO(raw)) as im:
            fmt = (im.format or "").upper()
            im.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        return None, f"Invalid or corrupted image: {exc}"

    arr = np.frombuffer(raw, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None or bgr.size == 0:
        return None, "OpenCV could not decode image bytes"
    return bgr, fmt


def preprocess_for_inference(bgr: np.ndarray, max_dim: int = 512) -> tuple[np.ndarray, np.ndarray]:
    """Resize preserving aspect ratio and apply CLAHE luminance normalization for consistent feature extraction."""
    h, w = bgr.shape[:2]
    scale = min(1.0, max_dim / max(1, max(h, w)))
    if scale < 1.0:
        bgr = cv2.resize(bgr, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    l_norm = clahe.apply(l_ch)
    enhanced = cv2.cvtColor(cv2.merge((l_norm, a_ch, b_ch)), cv2.COLOR_LAB2BGR)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    return enhanced, gray


def analyze_image_quality(raw: bytes | None, allowed_formats: tuple[str, ...] = ("JPEG", "PNG", "WEBP")) -> ImageQualityMetrics:
    """Evaluate resolution, blur (Laplacian variance), brightness, contrast, and readability using OpenCV."""
    if raw is None or len(raw) == 0:
        return ImageQualityMetrics(
            valid=False, format_name=None, width=0, height=0,
            blur_laplacian_var=0.0, brightness_mean=0.0, contrast_std=0.0,
            edge_density=0.0, dark_pixel_ratio=0.0, overexposed_ratio=0.0,
            quality_score=0.0, issues=["missing_photo"], error="No photograph provided",
        )

    bgr, fmt_or_err = decode_image_cv2(raw)
    if bgr is None:
        return ImageQualityMetrics(
            valid=False, format_name=None, width=0, height=0,
            blur_laplacian_var=0.0, brightness_mean=0.0, contrast_std=0.0,
            edge_density=0.0, dark_pixel_ratio=0.0, overexposed_ratio=0.0,
            quality_score=0.0, issues=["corrupted_or_invalid_image"], error=fmt_or_err,
        )

    fmt = fmt_or_err or "UNKNOWN"
    if allowed_formats and fmt not in allowed_formats:
        return ImageQualityMetrics(
            valid=False, format_name=fmt, width=int(bgr.shape[1]), height=int(bgr.shape[0]),
            blur_laplacian_var=0.0, brightness_mean=0.0, contrast_std=0.0,
            edge_density=0.0, dark_pixel_ratio=0.0, overexposed_ratio=0.0,
            quality_score=0.0, issues=["unsupported_format"], error=f"Unsupported image format: {fmt}",
        )

    height, width = bgr.shape[:2]
    _, gray = preprocess_for_inference(bgr, max_dim=512)
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    brightness = float(np.mean(gray))
    contrast = float(np.std(gray))
    edges = cv2.Canny(gray, 80, 180)
    edge_density = float(np.count_nonzero(edges)) / float(max(1, edges.size))
    dark_ratio = float(np.mean(gray < 45))
    over_ratio = float(np.mean(gray > 235))

    issues: list[str] = []

    # Resolution score [0, 1]
    min_side = min(width, height)
    if min_side < 64:
        res_score = 0.2
        issues.append("very_low_resolution")
    elif min_side < 240:
        res_score = 0.55 + 0.3 * (min_side - 64) / 176.0
        issues.append("low_resolution")
    elif min_side < 480:
        res_score = 0.85 + 0.15 * (min_side - 240) / 240.0
    else:
        res_score = 1.0

    # Blur score [0, 1] via Laplacian variance
    if lap_var < 20.0:
        blur_score = 0.25 + 0.25 * (lap_var / 20.0)
        issues.append("blurry_image")
    elif lap_var < 80.0:
        blur_score = 0.50 + 0.35 * ((lap_var - 20.0) / 60.0)
    elif lap_var < 150.0:
        blur_score = 0.85 + 0.15 * ((lap_var - 80.0) / 70.0)
    else:
        blur_score = 1.0

    # Brightness & readability score [0, 1]
    if brightness < 35.0:
        bright_score = max(0.15, brightness / 35.0 * 0.55)
        issues.append("too_dark")
    elif brightness > 225.0:
        bright_score = max(0.15, (255.0 - brightness) / 30.0 * 0.55)
        issues.append("overexposed")
    else:
        dist_from_ideal = abs(brightness - 128.0) / 100.0
        bright_score = max(0.6, 1.0 - 0.3 * dist_from_ideal)

    # Contrast / readability
    if contrast < 12.0:
        contrast_score = max(0.2, contrast / 12.0 * 0.5)
        issues.append("low_contrast_or_blank")
    elif contrast < 28.0:
        contrast_score = 0.5 + 0.35 * (contrast - 12.0) / 16.0
    else:
        contrast_score = 1.0

    score = 0.25 * res_score + 0.35 * blur_score + 0.20 * bright_score + 0.20 * contrast_score
    score = round(max(0.0, min(1.0, score)), 4)

    return ImageQualityMetrics(
        valid=True,
        format_name=fmt,
        width=int(width),
        height=int(height),
        blur_laplacian_var=round(lap_var, 2),
        brightness_mean=round(brightness, 2),
        contrast_std=round(contrast, 2),
        edge_density=round(edge_density, 4),
        dark_pixel_ratio=round(dark_ratio, 4),
        overexposed_ratio=round(over_ratio, 4),
        quality_score=score,
        issues=issues,
        error=None,
    )


def compute_dhash(raw: bytes | None) -> str | None:
    """Compute 64-bit difference hash (dHash) using OpenCV/PIL."""
    if not raw:
        return None
    bgr, _ = decode_image_cv2(raw)
    if bgr is not None:
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        resized = cv2.resize(gray, (9, 8), interpolation=cv2.INTER_AREA)
        diff = resized[:, :-1] > resized[:, 1:]
        bits = 0
        for val in diff.flatten():
            bits = (bits << 1) | int(bool(val))
        return f"{bits:016x}"
    return None


def compute_color_edge_embedding(raw: bytes | None) -> list[float] | None:
    """Compute a compact, L2-normalized 40-D HSV + edge-orientation histogram embedding via OpenCV."""
    if not raw:
        return None
    bgr, _ = decode_image_cv2(raw)
    if bgr is None:
        return None
    resized = cv2.resize(bgr, (128, 128), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
    hist_hs = cv2.calcHist([hsv], [0, 1], None, [8, 4], [0, 180, 0, 256]).flatten()

    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    mag, ang = cv2.cartToPolar(gx, gy, angleInDegrees=True)
    orient_hist = np.zeros(8, dtype=np.float32)
    bins = np.clip((ang / 45.0).astype(int), 0, 7)
    for b in range(8):
        orient_hist[b] = float(np.sum(mag[bins == b]))

    vec = np.concatenate([hist_hs.astype(np.float32), orient_hist])
    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec = vec / norm
    return [round(float(x), 6) for x in vec]


def embedding_cosine_similarity(a: list[float] | None, b: list[float] | None) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom <= 0:
        return 0.0
    sim = float(np.dot(va, vb) / denom)
    return max(0.0, min(1.0, sim))


def phash_similarity(h1: str | None, h2: str | None) -> tuple[float, int | None]:
    """Return (normalized similarity in [0, 1], hamming distance)."""
    if not h1 or not h2:
        return 0.0, None
    try:
        dist = (int(h1, 16) ^ int(h2, 16)).bit_count()
    except ValueError:
        return 0.0, None
    return round(1.0 - dist / 64.0, 4), dist


def is_valid_image_bytes(raw: bytes, allowed_formats: tuple[str, ...] = ("JPEG", "PNG", "WEBP")) -> tuple[bool, str | None]:
    metrics = analyze_image_quality(raw, allowed_formats=allowed_formats)
    return metrics.valid, metrics.error


def sanitize_extension(filename: str | None, fmt_name: str | None) -> str:
    ext_map = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}
    if fmt_name and fmt_name.upper() in ext_map:
        return ext_map[fmt_name.upper()]
    if filename:
        lower = filename.lower()
        for ext in (".jpg", ".jpeg", ".png", ".webp"):
            if lower.endswith(ext):
                return ".jpg" if ext == ".jpeg" else ext
    return ".jpg"


def euclidean_distance(v1: list[float], v2: list[float]) -> float:
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(v1, v2)))
