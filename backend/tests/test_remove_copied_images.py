"""Removing the copied image files: preview first, a checked backup, and links that stay closed for good."""

import json
import tarfile
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.main import create_app
from app.modules.catalog.models import Category, Product, ProductImage
from app.modules.content.models import MediaAsset
from app.modules.orders.models import OrderItem
from app.modules.users.models import AuditLog
from app.modules.users.permissions import PERMISSIONS
from scripts import refresh_store, remove_copied_images
from scripts.catalog_bundle import copy_media, index_media_assets
from scripts.import_scraped import import_scraped_data
from scripts.remove_copied_images import main
from tests.factories import headers_for
from tests.factories_extra import make_named_staff
from tests.test_import_safety import write_scrape
from tests.test_refresh_store import API, ORDER_TABLES, _place_order, _snapshot

COPIED_URL = "/media/scraped/products/a.webp"
OWN_URL = "/media/products/mine.webp"
COPIED, OWN = b"copied image", b"my photo"
COPIED_FILES = [
    "scraped/banners/ad.webp", "scraped/brands/b.webp", "scraped/categories/c.webp",
    "scraped/categories/p.webp", "scraped/products/a.webp",
]


@pytest.fixture
async def live_media(db: AsyncSession, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The live shop before any clean-up: copied products are on sale, their images are public."""
    data_dir, media = write_scrape(tmp_path), tmp_path / "media"
    (media / "products").mkdir()
    (media / "products" / "mine.webp").write_bytes(OWN)
    monkeypatch.setattr(get_settings(), "media_root", str(media))
    await import_scraped_data(db, data_dir=data_dir, publish=True)
    await index_media_assets(db, data_dir, media)
    db.add(MediaAsset(url=OWN_URL, relative_path="products/mine.webp", folder="products"))
    await db.commit()
    return media


@pytest.fixture
async def media(live_media: Path) -> Path:
    """The same shop after scripts.refresh_store: nothing public shows a copied image any more."""
    await refresh_store.main(apply=True, data_dir=live_media.parent / "data")
    return live_media


@pytest.fixture
def backups(tmp_path: Path) -> Path:
    return tmp_path / "backups"


@pytest.fixture
async def website(live_media: Path) -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=create_app()), base_url="http://test") as client:
        yield client


def _files(folder: Path) -> list[str]:
    return sorted(str(p.relative_to(folder)) for p in folder.rglob("*") if p.is_file())


def _names_in(backups: Path) -> set[str]:
    names: set[str] = set()
    for path in backups.iterdir():
        with tarfile.open(path) as backup:
            names |= set(backup.getnames())
    return names


def _write_mounts(file: Path, *folders: Path) -> Path:
    """What Linux lists in /proc/self/mountinfo inside a container."""
    mounted = [f"37 36 8:1 /srv {folder.resolve()} rw - ext4 /dev/sda1 rw" for folder in folders]
    file.write_text("\n".join(["36 35 0:52 / / rw - overlay overlay rw", *mounted]))
    return file


def _index_rows() -> Any:
    return select(MediaAsset.url).order_by(MediaAsset.url)


# --- Preview and refusals ---
async def test_preview_tells_what_goes_but_removes_nothing(
    db: AsyncSession, media: Path, backups: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    files, rows = _files(media), (await db.execute(_index_rows())).scalars().all()
    capsys.readouterr()

    await main(backup_dir=backups)

    out = capsys.readouterr().out
    assert "PREVIEW" in out and "Nothing was removed" in out
    assert "5  copied images" in out
    assert (_files(media), _files(backups)) == (files, [])
    await db.rollback()
    assert (await db.execute(_index_rows())).scalars().all() == rows


async def test_images_are_never_removed_without_a_backup_folder(media: Path) -> None:
    with pytest.raises(SystemExit, match="Nothing was removed.*--backup-dir"):
        await main(apply=True)

    assert set(COPIED_FILES) <= set(_files(media))


async def test_the_backup_may_not_be_saved_in_the_public_folder(media: Path) -> None:
    with pytest.raises(SystemExit, match="Nothing was removed.*anyone could download"):
        await main(apply=True, backup_dir=media / "products")

    assert set(COPIED_FILES) <= set(_files(media))


@pytest.mark.parametrize("is_mounted", [False, True])
async def test_in_a_container_the_backup_must_go_to_a_mounted_folder(
    media: Path, backups: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, is_mounted: bool
) -> None:
    mounts = _write_mounts(tmp_path / "mountinfo", *([backups] if is_mounted else []))
    monkeypatch.setattr(remove_copied_images, "MOUNTS", mounts)
    monkeypatch.setattr(remove_copied_images, "CONTAINER_FILES", (mounts,))

    if is_mounted:
        await main(apply=True, backup_dir=backups)
    else:
        with pytest.raises(SystemExit, match="Nothing was removed.*lost"):
            await main(apply=True, backup_dir=backups)

    assert (media / "scraped" / "products" / "a.webp").exists() is not is_mounted


async def test_refuses_while_shoppers_still_see_copied_images(live_media: Path, backups: Path) -> None:
    with pytest.raises(SystemExit) as refusal:
        await main(apply=True, backup_dir=backups)

    message = str(refusal.value)
    assert "Nothing was removed" in message and "scripts.refresh_store" in message
    for shown in ("Bra A", "Padded Bra", "Some Brand", "Their ad"):
        assert shown in message
    assert set(COPIED_FILES) <= set(_files(live_media)) and _files(backups) == []


@pytest.mark.parametrize("field", ["image_url", "icon_url"])
async def test_refusal_names_a_copied_picture_that_staff_put_back(
    db: AsyncSession, media: Path, backups: Path, field: str
) -> None:
    category = (await db.execute(select(Category).where(Category.slug == "panty"))).scalar_one()
    setattr(category, field, "/media/scraped/categories/p.webp")
    await db.commit()

    with pytest.raises(SystemExit, match="categories: Panty"):
        await main(apply=True, backup_dir=backups)


async def test_the_copy_that_belongs_to_the_code_is_never_removed(
    media: Path, backups: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(remove_copied_images, "CODE_COPY", media)

    with pytest.raises(SystemExit, match="Nothing was removed"):
        await main(apply=True, backup_dir=backups)

    assert set(COPIED_FILES) <= set(_files(media))


# --- Direct links ---
async def test_direct_links_stop_working_and_own_photos_stay(
    website: AsyncClient, media: Path, backups: Path
) -> None:
    assert (await website.get(COPIED_URL)).content == COPIED

    await main(apply=True, backup_dir=backups)

    assert (await website.get(COPIED_URL)).status_code == 404
    assert (await website.get("/media/scraped/.closed")).status_code == 404
    assert (await website.get(OWN_URL)).content == OWN
    assert _files(media) == ["products/mine.webp", "scraped/.closed"]


@pytest.mark.parametrize("url", [
    COPIED_URL, "/media//scraped/products/a.webp", "/media/%73craped/products/a.webp",
])
async def test_links_stay_closed_when_an_import_copies_the_images_back(
    website: AsyncClient, media: Path, backups: Path, tmp_path: Path, url: str
) -> None:
    source = tmp_path / "datastored"
    copy_media(media / "scraped", source / "scraped")
    await main(apply=True, backup_dir=backups)

    assert copy_media(source, media) == len(COPIED_FILES)

    assert (media / "scraped" / "products" / "a.webp").is_file()
    assert (await website.get(url)).status_code == 404


async def test_a_server_without_copied_images_can_be_closed_in_advance(
    website: AsyncClient, media: Path, backups: Path, tmp_path: Path
) -> None:
    source = tmp_path / "datastored"
    copy_media(media / "scraped", source / "scraped")
    await main(apply=True, backup_dir=backups)
    (media / "scraped" / ".closed").unlink()
    saved = _files(backups)

    await main(apply=True, backup_dir=backups)

    copy_media(source, media)
    assert (await website.get(COPIED_URL)).status_code == 404
    assert _files(backups) == saved, "there was nothing to back up"


# --- Backup ---
async def test_backup_holds_every_image_and_its_index_and_can_be_restored(
    website: AsyncClient, media: Path, backups: Path
) -> None:
    await main(apply=True, backup_dir=backups)

    [name] = _files(backups)
    with tarfile.open(backups / name) as backup:
        assert sorted(backup.getnames()) == ["image-index.json", *COPIED_FILES]
        index = json.load(backup.extractfile("image-index.json"))
        assert sorted(row["relative_path"] for row in index) == COPIED_FILES
        images = [member for member in backup.getmembers() if member.name.startswith("scraped/")]
        backup.extractall(media, members=images, filter="data")
    (media / "scraped" / ".closed").unlink()
    assert (await website.get(COPIED_URL)).content == COPIED


async def test_nothing_is_removed_when_the_backup_is_damaged(
    website: AsyncClient, media: Path, backups: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _bad_disk(source: Any, target: Any, length: int, *_: Any, **__: Any) -> None:
        target.write(b"\0" * length)

    monkeypatch.setattr(tarfile, "copyfileobj", _bad_disk)
    with pytest.raises(SystemExit, match="Nothing was removed"):
        await main(apply=True, backup_dir=backups)

    assert (await website.get(COPIED_URL)).content == COPIED
    assert _files(backups) == [], "a damaged backup must not look like a good one"


async def test_nothing_is_removed_when_the_disk_is_full(
    website: AsyncClient, media: Path, backups: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _disk_full(*_: Any, **__: Any) -> None:
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(tarfile, "copyfileobj", _disk_full)
    with pytest.raises(SystemExit, match="Nothing was removed.*No space left"):
        await main(apply=True, backup_dir=backups)

    assert (await website.get(COPIED_URL)).content == COPIED
    assert _files(backups) == []


# --- The shop's data ---
async def test_existing_orders_are_identical_before_and_after(
    website: AsyncClient, db: AsyncSession, live_media: Path, backups: Path
) -> None:
    await _place_order(website, db)
    await refresh_store.main(apply=True, data_dir=live_media.parent / "data")
    before = await _snapshot(db, ORDER_TABLES)

    await main(apply=True, backup_dir=backups)

    assert await _snapshot(db, ORDER_TABLES) == before
    assert (await db.execute(select(OrderItem.image_url))).scalar_one() == COPIED_URL


async def test_copied_products_still_need_own_photos_before_publishing(
    website: AsyncClient, db: AsyncSession, media: Path, backups: Path
) -> None:
    await main(apply=True, backup_dir=backups)
    staff = headers_for(await make_named_staff(db, "owner", list(PERMISSIONS)))
    product_id = (await db.execute(select(Product.id))).scalar_one()

    own_text = {"status": "active", "description_html": "<p>I wore this bra for a week to test it.</p>"}
    res = await website.patch(f"{API}/admin/products/{product_id}", json=own_text, headers=staff)

    assert (res.status_code, res.json()["error"]["code"]) == (409, "COPIED_CONTENT")
    assert (await db.execute(select(func.count(ProductImage.id)))).scalar_one() == 1


async def test_image_index_forgets_the_copied_images_only(
    db: AsyncSession, media: Path, backups: Path
) -> None:
    await main(apply=True, backup_dir=backups)

    await db.rollback()
    assert (await db.execute(_index_rows())).scalars().all() == [OWN_URL]
    removed = select(AuditLog.after).where(AuditLog.action == "remove_copied_images")
    [entry] = (await db.execute(removed)).scalars()
    assert (entry["images"], entry["backup"]) == (5, _files(backups)[0])


async def test_a_second_run_has_nothing_to_do(
    media: Path, backups: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    await main(apply=True, backup_dir=backups)
    saved = _files(backups)
    capsys.readouterr()

    await main(apply=True, backup_dir=backups)

    assert "Nothing left to change" in capsys.readouterr().out
    assert _files(backups) == saved


async def test_a_folder_left_half_done_is_finished_by_the_next_run(
    website: AsyncClient, media: Path, backups: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    unlink = Path.unlink

    def _locked(path: Path, missing_ok: bool = False) -> None:
        if path.name == "c.webp":
            raise PermissionError(13, "Permission denied")
        unlink(path, missing_ok)

    monkeypatch.setattr(Path, "unlink", _locked)
    with pytest.raises(SystemExit, match="could not be removed"):
        await main(apply=True, backup_dir=backups)
    assert (await website.get("/media/scraped/categories/c.webp")).status_code == 404, "closed already"
    monkeypatch.setattr(Path, "unlink", unlink)

    await main(apply=True, backup_dir=backups)

    assert _files(media) == ["products/mine.webp", "scraped/.closed"]
    assert set(COPIED_FILES) <= _names_in(backups), "the second backup must not replace the first"
