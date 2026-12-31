"""Post-VTON quality verification gate (pure Pillow, zero native-array overhead)."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageStat
from pydantic import BaseModel


class QualityReport(BaseModel):
    """Structured verification report for a generated try-on frame."""

    passed: bool
    width: int
    height: int
    color_similarity: float
    variance_score: float
    reasons: list[str]


def _extract_region_mean_rgb(
    img: Image.Image,
    box: tuple[float, float, float, float],
) -> tuple[float, float, float]:
    w, h = img.size
    crop = img.crop((int(w * box[0]), int(h * box[1]), int(w * box[2]), int(h * box[3]))).convert("RGB")
    stat = ImageStat.Stat(crop)
    return (float(stat.mean[0]), float(stat.mean[1]), float(stat.mean[2]))


def _extract_garment_foreground_rgb(garment_img: Image.Image) -> tuple[float, float, float]:
    """Estimate dominant garment RGB by sampling the central 50% (avoids background borders)."""
    return _extract_region_mean_rgb(garment_img, (0.25, 0.25, 0.75, 0.75))


def _rgb_similarity(a: tuple[float, float, float], b: tuple[float, float, float]) -> float:
    dist = math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)
    max_dist = math.sqrt(3.0 * (255.0**2))
    return max(0.0, min(1.0, 1.0 - (dist / max_dist)))


def evaluate_tryon_output(
    garment_path: Path,
    tryon_path: Path,
    *,
    torso_box: tuple[float, float, float, float] = (0.27, 0.22, 0.73, 0.84),
    min_width: int = 384,
    min_height: int = 512,
    min_color_similarity: float = 0.55,
) -> QualityReport:
    """Verify a try-on output image is valid, non-blank, and preserves garment color."""
    reasons: list[str] = []
    with Image.open(tryon_path) as raw_tryon:
        tryon_img = raw_tryon.convert("RGB")
        width, height = tryon_img.size

        if width < min_width or height < min_height:
            reasons.append(f"Resolution too small: {width}x{height} (min {min_width}x{min_height})")

        stat = ImageStat.Stat(tryon_img)
        variance_score = float(sum(stat.stddev) / 3.0)
        if variance_score < 8.0:
            reasons.append(f"Image appears blank or uniform (stddev={variance_score:.2f})")

        with Image.open(garment_path) as raw_garment:
            garment_img = raw_garment.convert("RGB")
            garment_rgb = _extract_garment_foreground_rgb(garment_img)

        torso_rgb = _extract_region_mean_rgb(tryon_img, torso_box)
        color_similarity = _rgb_similarity(garment_rgb, torso_rgb)
        if color_similarity < min_color_similarity:
            reasons.append(
                f"Garment color drift detected "
                f"(similarity={color_similarity:.2f} < {min_color_similarity:.2f})"
            )

    return QualityReport(
        passed=len(reasons) == 0,
        width=width,
        height=height,
        color_similarity=round(color_similarity, 4),
        variance_score=round(variance_score, 2),
        reasons=reasons,
    )
