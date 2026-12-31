"""Keep our own copy of the pictures that a scrape found."""

from __future__ import annotations

import asyncio
import hashlib
from dataclasses import dataclass, replace
from pathlib import Path
from urllib.parse import urlparse

import httpx

from app.core.config import get_settings
from scripts.scrape_results import Scrape
from scripts.scrape_source import Row

# Images must land where the API serves /media from (UPLOAD_DIR, from the environment or .env).
MEDIA_DIR = Path(get_settings().media_root) / "scraped"

ALLOWED_IMAGE_EXTS = {".webp", ".jpg", ".jpeg", ".png", ".gif", ".svg"}
PRODUCTS_PER_BATCH = 20


async def download_image(
    client: httpx.AsyncClient,
    url: str,
    subdir: str,
    sem: asyncio.Semaphore,
    media_dir: Path | None = None,
    stats: dict[str, int] | None = None,
) -> str:
    """Download image into <media_dir>/<subdir>/ and return /media/scraped/... path."""
    if not url or url.startswith("/media/"):
        return url
    target_root = media_dir or MEDIA_DIR
    parsed = urlparse(url)
    ext = Path(parsed.path).suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        ext = ".webp"
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]
    rel_dir = target_root / subdir
    rel_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{digest}{ext}"
    dest = rel_dir / filename
    public_path = f"/media/scraped/{subdir}/{filename}"
    if dest.exists() and dest.stat().st_size > 0:
        if stats is not None:
            stats["cached"] = stats.get("cached", 0) + 1
        return public_path

    for attempt in range(3):
        try:
            async with sem:
                resp = await client.get(url)
            if resp.status_code == 200 and resp.content:
                dest.write_bytes(resp.content)
                if stats is not None:
                    stats["downloaded"] = stats.get("downloaded", 0) + 1
                return public_path
        except Exception:
            pass
        await asyncio.sleep(0.4 * (attempt + 1))
    if stats is not None:
        stats["failed"] = stats.get("failed", 0) + 1
    return url  # fallback to original URL if download fails


@dataclass(frozen=True)
class ImageStore:
    """Puts pictures below media_dir and counts in `stats` what became of each."""

    client: httpx.AsyncClient
    sem: asyncio.Semaphore
    media_dir: Path
    stats: dict[str, int]

    async def keep_all(self, scrape: Scrape) -> Scrape:
        """The same scrape, pointing at our copies. A picture that cannot be fetched keeps its old address."""
        return replace(
            scrape,
            banners=await self._keep(scrape.banners, ("image_url", "image_mobile"), "banners"),
            categories=await self._keep(scrape.categories, ("image_url",), "categories"),
            blogs=await self._keep(scrape.blogs, ("cover_url",), "blog"),
            brands=await self._keep(scrape.brands, ("logo_url",), "brands"),
            products=await self._keep_product_images(scrape.products),
        )

    async def _keep(self, rows: list[Row], fields: tuple[str, ...], folder: str) -> list[Row]:
        """Copy the pictures named in these fields, one after another."""
        kept: list[Row] = []
        for row in rows:
            copies = {field: await self._copy(row[field], folder) for field in fields if row.get(field)}
            kept.append({**row, **copies})
        return kept

    async def _keep_product_images(self, products: list[Row]) -> list[Row]:
        kept: list[Row] = []
        for start in range(0, len(products), PRODUCTS_PER_BATCH):
            batch = products[start : start + PRODUCTS_PER_BATCH]
            kept.extend(await asyncio.gather(*[self._with_own_images(product) for product in batch]))
            print(f"      Product images processed: {len(kept)}/{len(products)}")
        return kept

    async def _with_own_images(self, product: Row) -> Row:
        images = await asyncio.gather(*[self._copy(url, "products") for url in product["images"]])
        return {**product, "images": list(images)}

    async def _copy(self, url: str, folder: str) -> str:
        return await download_image(self.client, url, folder, self.sem, self.media_dir, self.stats)
