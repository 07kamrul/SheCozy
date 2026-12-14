"""In-memory cosine-similarity index over product image embeddings (active products only).

Loaded lazily into a numpy matrix and refreshed when older than the TTL or after invalidate().
Good for catalogs up to ~100k images per process; swap for pgvector when it grows beyond that.
"""

import asyncio
import time
from dataclasses import dataclass

import numpy as np
import structlog
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Product, ProductImage

log = structlog.get_logger()
INDEX_TTL_SECONDS = 300


@dataclass(frozen=True)
class ImageHit:
    image_id: int
    product_id: int
    score: float


@dataclass(frozen=True)
class _Snapshot:
    image_ids: np.ndarray
    product_ids: np.ndarray
    matrix: np.ndarray  # rows L2-normalized, float32
    loaded_at: float

    @property
    def dims(self) -> int:
        return int(self.matrix.shape[1]) if self.matrix.ndim == 2 and self.matrix.size else 0


_EMPTY = _Snapshot(np.empty(0, np.int64), np.empty(0, np.int64), np.empty((0, 0), np.float32), 0.0)


def _build(rows: list[tuple[int, int, list[float]]]) -> _Snapshot:
    if not rows:
        return _Snapshot(_EMPTY.image_ids, _EMPTY.product_ids, _EMPTY.matrix, time.monotonic())
    # Keep only the dominant dimensionality (embedder switches leave stale vectors behind).
    lengths = np.bincount([len(r[2]) for r in rows])
    dims = int(lengths.argmax())
    kept = [r for r in rows if len(r[2]) == dims]
    matrix = np.asarray([r[2] for r in kept], dtype=np.float32)
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    matrix = matrix / np.where(norms == 0, 1, norms)
    return _Snapshot(
        np.asarray([r[0] for r in kept], dtype=np.int64),
        np.asarray([r[1] for r in kept], dtype=np.int64),
        matrix,
        time.monotonic(),
    )


class ImageIndex:
    def __init__(self, ttl_seconds: int = INDEX_TTL_SECONDS) -> None:
        self._ttl = ttl_seconds
        self._snapshot = _EMPTY
        self._stale = True
        self._lock = asyncio.Lock()

    def invalidate(self) -> None:
        self._stale = True

    def _needs_refresh(self) -> bool:
        return self._stale or time.monotonic() - self._snapshot.loaded_at > self._ttl

    async def ensure_loaded(self, db: AsyncSession) -> None:
        if not self._needs_refresh():
            return
        async with self._lock:
            if not self._needs_refresh():
                return
            stmt = (
                select(ProductImage.id, ProductImage.product_id, ProductImage.embedding)
                .join(Product, Product.id == ProductImage.product_id)
                .where(
                    Product.status == "active",
                    Product.deleted_at.is_(None),
                    ProductImage.embedding.is_not(None),
                    func.cardinality(ProductImage.embedding) > 0,
                )
            )
            rows = [(i, p, list(e)) for i, p, e in (await db.execute(stmt)).all()]
            self._snapshot = _build(rows)
            self._stale = False
            log.info("image_index_loaded", images=len(self._snapshot.image_ids), dims=self._snapshot.dims)

    def search(self, query: list[float], top_k: int) -> list[ImageHit]:
        snap = self._snapshot
        vector = np.asarray(query, dtype=np.float32)
        if not snap.image_ids.size or vector.shape[0] != snap.dims:
            return []
        norm = float(np.linalg.norm(vector))
        scores = snap.matrix @ (vector / norm if norm else vector)
        k = min(top_k, scores.shape[0])
        top = np.argpartition(-scores, k - 1)[:k]
        ordered = top[np.argsort(-scores[top])]
        return [ImageHit(int(snap.image_ids[i]), int(snap.product_ids[i]), float(scores[i])) for i in ordered]


image_index = ImageIndex()
