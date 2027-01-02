"""Search: typeahead suggestions (cached) and image search with histogram embeddings."""

import io
from collections.abc import AsyncIterator
from decimal import Decimal
from pathlib import Path

import numpy as np
import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.tasks import drain
from app.modules.catalog.models import Category, Product, ProductImage, ProductVariant
from app.modules.search.embedders import (
    ClipEmbedder,
    EmbedderUnavailable,
    HistogramEmbedder,
    InvalidImage,
    _embedder_for,
    get_embedder,
)
from app.modules.search.index import ImageHit, ImageIndex, _build, image_index
from app.modules.search.service import best_per_product, embed_product_images, resolve_media_path
from tests.factories import headers_for, make_catalog, make_staff

API = "/api/v1"
RED, BLUE, GREEN = (220, 20, 30), (20, 40, 220), (30, 200, 60)


def _png(color: tuple[int, int, int], size: tuple[int, int] = (120, 160), fmt: str = "PNG") -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format=fmt)
    return buffer.getvalue()


@pytest.fixture(autouse=True)
async def _fresh_index() -> AsyncIterator[None]:
    image_index.invalidate()
    yield
    image_index.invalidate()


@pytest.fixture
def media(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    settings = get_settings()
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    return tmp_path


def _media_url(name: str) -> str:
    return f"{get_settings().media_url.rstrip('/')}/{name}"


async def _product_with_image(
    db: AsyncSession, media: Path, slug: str, color: tuple[int, int, int], category_id: int
) -> Product:
    (media / "products").mkdir(exist_ok=True)
    (media / "products" / f"{slug}.png").write_bytes(_png(color))
    product = Product(
        slug=slug,
        name_en=slug.replace("-", " ").title(),
        primary_category_id=category_id,
        status="active",
        tags=[],
    )
    product.variants = [ProductVariant(sku=f"SKU-{slug}", price=Decimal("500"))]
    product.images = [ProductImage(url=_media_url(f"products/{slug}.png"))]
    db.add(product)
    await db.commit()
    return product


# --- Suggest ---
async def test_suggest_returns_products_and_categories(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    db.add(ProductImage(product_id=cat["product"].id, url="https://cdn.test/bra.jpg"))
    await db.commit()
    res = await client.get(f"{API}/search/suggest", params={"q": "push up"})
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["products"][0] == {
        "slug": "soft-push-up-bra",
        "name": "Soft Push Up Bra",
        "name_bn": None,
        "image_url": "https://cdn.test/bra.jpg",
        "price": "650.00",
    }
    assert data["categories"] == [{"slug": "push-up-bra", "name": "Push Up Bra", "name_bn": None}]


async def test_suggest_is_cached_for_60_seconds(client: AsyncClient, db: AsyncSession) -> None:
    cat = await make_catalog(db)
    first = (await client.get(f"{API}/search/suggest", params={"q": "Soft"})).json()["data"]
    product = await db.get(Product, cat["product"].id)
    product.status = "archived"
    await db.commit()
    cached = (await client.get(f"{API}/search/suggest", params={"q": "soft"})).json()["data"]
    assert cached == first and len(first["products"]) == 1
    fresh = (await client.get(f"{API}/search/suggest", params={"q": "soft push"})).json()["data"]
    assert fresh["products"] == []


async def test_suggest_validation_and_wildcards(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    assert (await client.get(f"{API}/search/suggest", params={"q": "a"})).status_code == 422
    assert (await client.get(f"{API}/search/suggest")).status_code == 422
    res = (await client.get(f"{API}/search/suggest", params={"q": "%%"})).json()["data"]
    assert res == {"products": [], "categories": []}


async def test_suggest_tolerates_typos_via_trigram(client: AsyncClient, db: AsyncSession) -> None:
    await make_catalog(db)
    res = (await client.get(f"{API}/search/suggest", params={"q": "Soft Push Up Bar"})).json()["data"]
    assert [p["slug"] for p in res["products"]] == ["soft-push-up-bra"]


# --- Embedders ---
def test_histogram_embedder_is_normalized_and_color_sensitive() -> None:
    embedder = HistogramEmbedder()
    red, red2, blue = (np.asarray(embedder.embed(_png(c))) for c in (RED, (215, 25, 35), BLUE))
    assert red.shape == (HistogramEmbedder.dims,) == (528,)
    assert abs(np.linalg.norm(red) - 1) < 1e-5
    assert float(red @ red2) > 0.85 > 0.2 > float(red @ blue)
    jpeg = np.asarray(embedder.embed(_png(RED, fmt="JPEG")))
    assert float(red @ jpeg) > 0.85


def test_embedder_rejects_corrupt_bytes() -> None:
    with pytest.raises(InvalidImage):
        HistogramEmbedder().embed(b"not an image")


def test_clip_embedder_is_selected_by_setting_and_fails_clearly(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "image_embedder", "clip")
    embedder = get_embedder()
    assert isinstance(embedder, ClipEmbedder)
    with pytest.raises(EmbedderUnavailable) as exc:
        embedder.embed(_png(RED))
    assert "imagesearch" in exc.value.message
    _embedder_for.cache_clear()


# --- Index ---
def test_index_build_drops_mismatched_dimensions_and_search() -> None:
    snap = _build([(1, 10, [1.0, 0.0]), (2, 11, [0.0, 1.0]), (3, 12, [1.0, 0.0, 0.0])])
    assert snap.dims == 2 and list(snap.image_ids) == [1, 2]
    index = ImageIndex()
    index._snapshot = snap  # noqa: SLF001 - unit test of search math
    hits = index.search([0.9, 0.1], top_k=5)
    assert [h.image_id for h in hits] == [1, 2] and hits[0].score > hits[1].score
    assert index.search([1.0, 0.0, 0.0], top_k=5) == []


def test_best_per_product_keeps_first_hit_per_product() -> None:
    hits = [ImageHit(1, 10, 0.9), ImageHit(2, 10, 0.8), ImageHit(3, 11, 0.7), ImageHit(4, 12, 0.6)]
    assert [h.image_id for h in best_per_product(hits, 2)] == [1, 3]


def test_resolve_media_path_blocks_remote_and_traversal(media: Path) -> None:
    assert resolve_media_path(_media_url("products/a.png")) == (media / "products" / "a.png").resolve()
    assert resolve_media_path("/media/scraped/products/a.webp") == (
        media / "scraped" / "products" / "a.webp"
    ).resolve()
    assert resolve_media_path("https://cdn.example.com/a.png") is None
    assert resolve_media_path(_media_url("../../etc/passwd")) is None


# --- Image search ---
async def test_image_search_ranks_matching_color_first(
    client: AsyncClient, db: AsyncSession, media: Path
) -> None:
    cat = Category(slug="bras", name_en="Bras")
    db.add(cat)
    await db.commit()
    red = await _product_with_image(db, media, "red-lace-bra", RED, cat.id)
    blue = await _product_with_image(db, media, "blue-cotton-bra", BLUE, cat.id)
    for product in (red, blue):
        await embed_product_images(product.id)
    files = {"file": ("query.png", _png((210, 30, 40), size=(300, 300)), "image/png")}
    res = await client.post(f"{API}/search/image", files=files)
    assert res.status_code == 200, res.text
    results = res.json()["data"]
    assert [r["slug"] for r in results] == ["red-lace-bra", "blue-cotton-bra"]
    assert results[0]["score"] > results[1]["score"]
    assert results[0]["price"] == "500.00" and results[0]["image_url"].endswith("red-lace-bra.png")


async def test_image_search_with_empty_index_returns_nothing(client: AsyncClient) -> None:
    files = {"file": ("q.webp", _png(GREEN, fmt="WEBP"), "image/webp")}
    res = await client.post(f"{API}/search/image", files=files)
    assert res.status_code == 200 and res.json()["data"] == []


async def test_image_search_upload_validation(client: AsyncClient) -> None:
    gif = io.BytesIO()
    Image.new("RGB", (10, 10), RED).save(gif, format="GIF")
    cases = [
        (("q.gif", gif.getvalue(), "image/gif"), 415),
        (("q.png", gif.getvalue(), "image/png"), 415),
        (("q.png", b"garbage-bytes", "image/png"), 400),
        (("q.png", b"", "image/png"), 400),
        (("q.png", b"\x89PNG" + b"0" * (3 * 1024 * 1024), "image/png"), 413),
    ]
    for file_tuple, expected in cases:
        res = await client.post(f"{API}/search/image", files={"file": file_tuple})
        assert res.status_code == expected, (file_tuple[0], file_tuple[2], res.text)
    assert (await client.post(f"{API}/search/image")).status_code == 422


async def test_image_search_returns_503_when_clip_missing(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "image_embedder", "clip")
    res = await client.post(f"{API}/search/image", files={"file": ("q.png", _png(RED), "image/png")})
    assert res.status_code == 503 and res.json()["error"]["code"] == "IMAGE_SEARCH_UNAVAILABLE"
    _embedder_for.cache_clear()


async def test_embed_task_skips_remote_and_broken_images(db: AsyncSession, media: Path) -> None:
    cat = await make_catalog(db)
    (media / "broken.png").write_bytes(b"not really a png")
    db.add_all(
        [
            ProductImage(product_id=cat["product"].id, url="https://cdn.example.com/remote.jpg"),
            ProductImage(product_id=cat["product"].id, url=_media_url("broken.png")),
            ProductImage(product_id=cat["product"].id, url=_media_url("missing.png")),
        ]
    )
    await db.commit()
    await embed_product_images(cat["product"].id)
    rows = (await db.execute(select(ProductImage.embedding))).scalars().all()
    assert rows == [None, None, None]


async def test_admin_reindex_enqueues_embedding(client: AsyncClient, db: AsyncSession, media: Path) -> None:
    cat = Category(slug="bras", name_en="Bras")
    db.add(cat)
    await db.commit()
    product = await _product_with_image(db, media, "green-bra", GREEN, cat.id)
    h = headers_for(await make_staff(db, ["products.write"]))
    res = await client.post(f"{API}/admin/search/reindex", headers=h)
    assert res.status_code == 202 and res.json()["data"] == {"queued": 1}
    await drain()
    image = (await db.execute(select(ProductImage).where(ProductImage.product_id == product.id))).scalar_one()
    assert image.embedding is not None and len(image.embedding) == HistogramEmbedder.dims


async def test_admin_reindex_requires_products_write(client: AsyncClient, db: AsyncSession) -> None:
    assert (await client.post(f"{API}/admin/search/reindex")).status_code == 401
    h = headers_for(await make_staff(db, ["products.read"]))
    assert (await client.post(f"{API}/admin/search/reindex", headers=h)).status_code == 403
