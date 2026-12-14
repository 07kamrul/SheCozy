"""Image embedders for visual search.

HistogramEmbedder (default) needs only Pillow + numpy: an HSV color histogram plus a coarse
grayscale layout grid, L2-normalized. ClipEmbedder uses open_clip/torch (optional extra
`imagesearch`) and is imported lazily so the API runs without those heavy dependencies.
"""

import io
import itertools
from functools import lru_cache
from typing import Any, Protocol

import numpy as np
from PIL import Image, UnidentifiedImageError

from app.core.config import get_settings
from app.core.errors import AppError

THUMB_SIZE = (64, 64)
HIST_BINS = 8  # per HSV channel → 512 dims
LAYOUT_GRID = 4  # 4x4 grayscale grid → 16 dims
LAYOUT_WEIGHT = 0.3  # color dominates; layout breaks ties
MAX_PIXELS = 40_000_000  # refuse decompression bombs before decoding
CLIP_MODEL = "ViT-B-32"
CLIP_PRETRAINED = "laion2b_s34b_b79k"


class InvalidImage(AppError):
    status_code = 400
    code = "INVALID_IMAGE"


class EmbedderUnavailable(AppError):
    status_code = 503
    code = "IMAGE_SEARCH_UNAVAILABLE"


class Embedder(Protocol):
    name: str

    def embed(self, image_bytes: bytes) -> list[float]: ...


def open_image(image_bytes: bytes) -> Image.Image:
    """Decode and normalize to RGB; raises InvalidImage for corrupt/unsupported or oversized input."""
    try:
        image = Image.open(io.BytesIO(image_bytes))
        width, height = image.size
        if width * height > MAX_PIXELS:
            raise InvalidImage("Image dimensions are too large")
        image.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise InvalidImage("Could not read the image. Please upload a JPEG, PNG or WebP photo.") from exc
    return image.convert("RGB")


def _l2(vector: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(vector))
    return vector / norm if norm > 0 else vector


def soft_hsv_histogram(hsv: np.ndarray) -> np.ndarray:
    """Trilinear soft-binned HSV histogram (hue wraps around) — robust to colors near bin edges."""
    position = hsv.astype(np.float64) * HIST_BINS / 256.0 - 0.5
    low = np.floor(position).astype(np.int64)
    frac = position - low
    hist = np.zeros(HIST_BINS**3, dtype=np.float64)
    for offsets in itertools.product((0, 1), repeat=3):
        idx = low + np.asarray(offsets)
        weight = np.prod(np.where(np.asarray(offsets) == 1, frac, 1.0 - frac), axis=1)
        hue = idx[:, 0] % HIST_BINS
        sat, val = np.clip(idx[:, 1], 0, HIST_BINS - 1), np.clip(idx[:, 2], 0, HIST_BINS - 1)
        hist += np.bincount((hue * HIST_BINS + sat) * HIST_BINS + val, weights=weight, minlength=HIST_BINS**3)
    return hist


class HistogramEmbedder:
    name = "histogram"
    dims = HIST_BINS**3 + LAYOUT_GRID**2

    def embed(self, image_bytes: bytes) -> list[float]:
        thumb = open_image(image_bytes).resize(THUMB_SIZE, Image.Resampling.BILINEAR)
        hist = soft_hsv_histogram(np.asarray(thumb.convert("HSV")).reshape(-1, 3))
        gray = thumb.convert("L").resize((LAYOUT_GRID, LAYOUT_GRID), Image.Resampling.BOX)
        layout = np.asarray(gray, dtype=np.float64).reshape(-1) / 255.0
        vector = np.concatenate([_l2(hist), _l2(layout) * LAYOUT_WEIGHT])
        return _l2(vector).astype(np.float32).tolist()


class ClipEmbedder:
    """CLIP image embeddings. Requires `uv sync --extra imagesearch` (open_clip + torch)."""

    name = "clip"

    def __init__(self) -> None:
        self._model: Any = None
        self._preprocess: Any = None
        self._torch: Any = None

    def _load(self) -> None:
        if self._model is not None:
            return
        try:
            import open_clip  # type: ignore[import-not-found]
            import torch  # type: ignore[import-not-found]
        except ImportError as exc:
            raise EmbedderUnavailable(
                "CLIP image search is not installed. Install the 'imagesearch' extra "
                "(open-clip-torch, torch) or set SC_IMAGE_EMBEDDER=histogram."
            ) from exc
        model, _, preprocess = open_clip.create_model_and_transforms(CLIP_MODEL, pretrained=CLIP_PRETRAINED)
        model.eval()
        self._model, self._preprocess, self._torch = model, preprocess, torch

    def embed(self, image_bytes: bytes) -> list[float]:
        self._load()
        image = open_image(image_bytes)
        with self._torch.no_grad():
            features = self._model.encode_image(self._preprocess(image).unsqueeze(0))
        return _l2(features[0].cpu().numpy().astype(np.float64)).astype(np.float32).tolist()


@lru_cache
def _embedder_for(kind: str) -> Embedder:
    return ClipEmbedder() if kind == "clip" else HistogramEmbedder()


def get_embedder() -> Embedder:
    return _embedder_for(get_settings().image_embedder)
