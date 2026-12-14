"""Typeahead suggestions (ILIKE + pg_trgm) and visual search over product image embeddings."""

import asyncio
import io
from collections.abc import Sequence
from pathlib import Path
from typing import Any
from urllib.parse import unquote

import structlog
from PIL import Image, UnidentifiedImageError
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cache import cache
from app.core.config import get_settings
from app.core.db import SessionFactory
from app.core.errors import AppError
from app.core.tasks import enqueue, task
from app.modules.catalog.models import Category, Product, ProductImage, ProductVariant
from app.modules.search.embedders import InvalidImage, get_embedder
from app.modules.search.index import ImageHit, image_index
from app.modules.search.schemas import CategorySuggestion, ImageMatch, ProductSuggestion, SuggestOut

log = structlog.get_logger()
SUGGEST_PRODUCTS = 6
SUGGEST_CATEGORIES = 3
SUGGEST_CACHE_TTL = 60
SUGGEST_CACHE_PREFIX = "search:suggest:"
MAX_UPLOAD_BYTES = 3 * 1024 * 1024
ALLOWED_CONTENT_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})
ALLOWED_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})
TOP_IMAGES = 40
MAX_IMAGE_RESULTS = 24
EMBED_TASK = "search.embed_product_images"


class FileTooLarge(AppError):
    status_code = 413
    code = "FILE_TOO_LARGE"


class UnsupportedMediaType(AppError):
    status_code = 415
    code = "UNSUPPORTED_MEDIA_TYPE"


def _active_product() -> Any:
    return (Product.status == "active") & Product.deleted_at.is_(None)


def _min_price() -> Any:
    return (
        select(func.min(ProductVariant.price))
        .where(ProductVariant.product_id == Product.id, ProductVariant.is_active.is_(True))
        .correlate(Product)
        .scalar_subquery()
    )


def _first_image() -> Any:
    return (
        select(ProductImage.url)
        .where(ProductImage.product_id == Product.id)
        .order_by(ProductImage.sort_order, ProductImage.id)
        .limit(1)
        .correlate(Product)
        .scalar_subquery()
    )


def _like(q: str) -> str:
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


# --- Suggest ---
async def _suggest_products(db: AsyncSession, q: str) -> list[ProductSuggestion]:
    pattern = _like(q)
    stmt = (
        select(Product.slug, Product.name_en, Product.name_bn, _first_image(), _min_price())
        .where(
            _active_product(),
            or_(
                Product.name_en.ilike(pattern, escape="\\"),
                Product.name_bn.ilike(pattern, escape="\\"),
                Product.name_en.op("%")(q),
            ),
        )
        .order_by(func.similarity(Product.name_en, q).desc(), Product.sold_count.desc(), Product.id)
        .limit(SUGGEST_PRODUCTS)
    )
    return [
        ProductSuggestion(slug=slug, name=name, name_bn=name_bn, image_url=image, price=price)
        for slug, name, name_bn, image, price in (await db.execute(stmt)).all()
    ]


async def _suggest_categories(db: AsyncSession, q: str) -> list[CategorySuggestion]:
    pattern = _like(q)
    stmt = (
        select(Category.slug, Category.name_en)
        .where(
            Category.is_active.is_(True),
            or_(Category.name_en.ilike(pattern, escape="\\"), Category.name_bn.ilike(pattern, escape="\\")),
        )
        .order_by(func.similarity(Category.name_en, q).desc(), Category.sort_order, Category.id)
        .limit(SUGGEST_CATEGORIES)
    )
    return [CategorySuggestion(slug=slug, name=name) for slug, name in (await db.execute(stmt)).all()]


async def suggest(db: AsyncSession, q: str) -> SuggestOut:
    query = " ".join(q.split())
    key = f"{SUGGEST_CACHE_PREFIX}{query.lower()}"
    cached = await cache.get(key)
    if cached is not None:
        return SuggestOut.model_validate(cached)
    result = SuggestOut(
        products=await _suggest_products(db, query), categories=await _suggest_categories(db, query)
    )
    await cache.set(key, result.model_dump(mode="json"), SUGGEST_CACHE_TTL)
    return result


# --- Image search ---
def validate_upload(content_type: str | None, data: bytes) -> None:
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise UnsupportedMediaType("Please upload a JPEG, PNG or WebP image")
    if len(data) > MAX_UPLOAD_BYTES:
        raise FileTooLarge("Image is too large. The maximum size is 3 MB.")
    if not data:
        raise InvalidImage("The uploaded file is empty")
    try:
        detected = Image.open(io.BytesIO(data)).format
    except (UnidentifiedImageError, OSError) as exc:
        raise InvalidImage("Could not read the image. Please upload a JPEG, PNG or WebP photo.") from exc
    if detected not in ALLOWED_FORMATS:
        raise UnsupportedMediaType("Please upload a JPEG, PNG or WebP image")


def best_per_product(hits: Sequence[ImageHit], limit: int) -> list[ImageHit]:
    """Hits arrive sorted by score; keep each product's best image, preserving order."""
    seen: set[int] = set()
    best: list[ImageHit] = []
    for hit in hits:
        if hit.product_id not in seen:
            seen.add(hit.product_id)
            best.append(hit)
    return best[:limit]


async def _cards(db: AsyncSession, hits: list[ImageHit]) -> list[ImageMatch]:
    if not hits:
        return []
    products = {
        pid: (slug, name, name_bn, price)
        for pid, slug, name, name_bn, price in (
            await db.execute(
                select(Product.id, Product.slug, Product.name_en, Product.name_bn, _min_price()).where(
                    Product.id.in_([h.product_id for h in hits]), _active_product()
                )
            )
        ).all()
    }
    urls = dict(
        (
            await db.execute(
                select(ProductImage.id, ProductImage.url).where(
                    ProductImage.id.in_([h.image_id for h in hits])
                )
            )
        ).all()
    )
    return [
        ImageMatch(
            slug=products[h.product_id][0],
            name=products[h.product_id][1],
            name_bn=products[h.product_id][2],
            price=products[h.product_id][3],
            image_url=urls.get(h.image_id),
            score=round(h.score, 4),
        )
        for h in hits
        if h.product_id in products
    ]


async def image_search(db: AsyncSession, data: bytes, content_type: str | None) -> list[ImageMatch]:
    """Embed the uploaded image (never stored) and return the most similar products."""
    validate_upload(content_type, data)
    vector = await asyncio.to_thread(get_embedder().embed, data)
    await image_index.ensure_loaded(db)
    hits = best_per_product(image_index.search(vector, TOP_IMAGES), MAX_IMAGE_RESULTS)
    return await _cards(db, hits)


# --- Embedding pipeline ---
def resolve_media_path(url: str) -> Path | None:
    """Map a public media URL to a file under media_root; None for remote or unsafe URLs."""
    settings = get_settings()
    prefix = settings.media_url.rstrip("/") + "/"
    if not url.startswith(prefix):
        return None
    root = Path(settings.media_root).resolve()
    candidate = (root / unquote(url[len(prefix) :])).resolve()
    return candidate if candidate.is_relative_to(root) else None


async def _embed_image(image: ProductImage) -> bool:
    path = resolve_media_path(image.url)
    if path is None:
        log.info("image_embed_skipped_remote", image_id=image.id)
        return False
    try:
        data = await asyncio.to_thread(path.read_bytes)
        image.embedding = await asyncio.to_thread(get_embedder().embed, data)
    except (OSError, InvalidImage) as exc:
        log.warning("image_embed_failed", image_id=image.id, error=str(exc))
        return False
    return True


@task(EMBED_TASK)
async def embed_product_images(product_id: int) -> None:
    async with SessionFactory() as db:
        images = (
            (await db.execute(select(ProductImage).where(ProductImage.product_id == product_id)))
            .scalars()
            .all()
        )
        embedded = [await _embed_image(image) for image in images]
        await db.commit()
    image_index.invalidate()
    log.info("image_embed_done", product_id=product_id, embedded=sum(embedded), total=len(embedded))


async def reindex_all(db: AsyncSession) -> int:
    ids = (await db.execute(select(Product.id).where(_active_product()).order_by(Product.id))).scalars().all()
    for product_id in ids:
        enqueue(EMBED_TASK, product_id=product_id)
    return len(ids)
