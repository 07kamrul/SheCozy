"""POST /admin/catalog-sync/upload-bundle: what it answers, saves and leaves behind."""

import tarfile
import tempfile
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import SessionFactory
from app.modules.catalog.models import Product
from app.modules.content.models import CatalogSyncRun, MediaAsset
from app.modules.users.models import AuditLog
from scripts import import_scraped
from scripts.catalog_bundle import build_bundle
from tests.factories import headers_for, make_staff
from tests.test_import_safety import write_scrape

URL = "/api/v1/admin/catalog-sync/upload-bundle"


@pytest.fixture
async def admin(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_staff(db, super_admin=True))


@pytest.fixture
def bundle(tmp_path: Path) -> bytes:
    path = tmp_path / "catalog.tar.gz"
    build_bundle(write_scrape(tmp_path), tmp_path / "media", path)
    return path.read_bytes()


@pytest.fixture
def incomplete_bundle(tmp_path: Path) -> bytes:
    """A bundle that names a picture it does not hold."""
    path = tmp_path / "incomplete.tar.gz"
    products = write_scrape(tmp_path) / "products.json"
    products.write_text(products.read_text().replace("a.webp", "not-in-the-bundle.webp"))
    with tarfile.open(path, "w:gz") as tar:
        tar.add(products, arcname="data/scraped/products.json")
    return path.read_bytes()


@pytest.fixture
def workspace(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The folder for temporary files, empty at the start of the test."""
    folder = tmp_path / "tmp"
    folder.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(folder))
    return folder


@pytest.fixture
def cache_clears(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    """How many products other connections could already see, each time the storefront caches were cleared."""
    seen: list[int] = []

    async def note_saved_products() -> None:
        async with SessionFactory() as other:
            seen.append(await _count(other, Product))

    monkeypatch.setattr(import_scraped, "invalidate_storefront_caches", note_saved_products)
    return seen


async def _upload(client: AsyncClient, headers: dict[str, str], content: bytes, **params: Any) -> Response:
    files = {"file": ("catalog.tar.gz", content, "application/gzip")}
    return await client.post(URL, headers=headers, params=params, files=files)


def _names(folder: Path) -> list[str]:
    return [path.name for path in folder.iterdir()]


async def _count(db: AsyncSession, model: Any) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


async def test_upload_answers_with_a_summary_and_records_the_run(
    client: AsyncClient, db: AsyncSession, admin: dict[str, str], bundle: bytes
) -> None:
    res = await _upload(client, admin, bundle)

    data = res.json()["data"]
    assert (res.status_code, data["extracted_files"], data["dry_run"]) == (200, 12, False)
    assert data["summary"]["products_created"] == 1
    assert data["summary"]["media_assets_indexed"] == 5
    run = (await db.execute(select(CatalogSyncRun))).scalar_one()
    assert (run.state, run.stage, run.source, run.exit_code) == ("succeeded", "done", "bundle", 0)
    assert run.message == "Uploaded catalog bundle imported successfully"
    assert (run.media_root, run.summary) == (str(Path(get_settings().media_root)), data["summary"])
    assert run.finished_at is not None and run.started_at <= run.finished_at
    assert set((await db.execute(select(MediaAsset.source))).scalars()) == {"bundle"}


async def test_dry_run_reports_the_same_but_saves_nothing(
    client: AsyncClient, db: AsyncSession, admin: dict[str, str], bundle: bytes, cache_clears: list[int]
) -> None:
    data = (await _upload(client, admin, bundle, dry_run=True)).json()["data"]

    assert (data["extracted_files"], data["dry_run"]) == (12, True)
    assert (data["summary"]["products_created"], data["summary"]["media_assets_indexed"]) == (1, 5)
    assert [await _count(db, model) for model in (Product, MediaAsset, CatalogSyncRun)] == [0, 0, 0]
    assert cache_clears == []


async def test_caches_are_cleared_after_the_upload_is_saved(
    client: AsyncClient, admin: dict[str, str], bundle: bytes, cache_clears: list[int]
) -> None:
    await _upload(client, admin, bundle)

    assert cache_clears == [1]


async def test_only_an_update_overwrites_what_is_there(
    client: AsyncClient, admin: dict[str, str], bundle: bytes
) -> None:
    await _upload(client, admin, bundle)

    again = (await _upload(client, admin, bundle)).json()["data"]["summary"]
    updated = (await _upload(client, admin, bundle, update_existing=True)).json()["data"]["summary"]

    assert (again["products_skipped"], again["products_updated"]) == (1, 0)
    assert (updated["products_skipped"], updated["products_updated"]) == (0, 1)


async def test_a_bundle_without_all_its_pictures_is_refused(
    client: AsyncClient, db: AsyncSession, admin: dict[str, str], incomplete_bundle: bytes
) -> None:
    res = await _upload(client, admin, incomplete_bundle)

    assert (res.status_code, res.json()["error"]["code"]) == (400, "INVALID_BUNDLE")
    assert res.json()["error"]["message"] == "1 media files missing"
    assert [await _count(db, model) for model in (Product, CatalogSyncRun)] == [0, 0]


@pytest.mark.parametrize("content", [b"not a bundle", b"", b"\x1f\x8b\x08\x00broken"])
async def test_a_file_that_is_no_bundle_is_refused(
    client: AsyncClient, admin: dict[str, str], content: bytes
) -> None:
    res = await _upload(client, admin, content)

    assert (res.status_code, res.json()["error"]["code"]) == (400, "INVALID_BUNDLE")


async def test_a_half_uploaded_bundle_is_refused(
    client: AsyncClient, admin: dict[str, str], bundle: bytes
) -> None:
    res = await _upload(client, admin, bundle[: len(bundle) // 2])

    assert (res.status_code, res.json()["error"]["code"]) == (400, "INVALID_BUNDLE")


async def test_an_upload_is_in_the_audit_log(
    client: AsyncClient, db: AsyncSession, admin: dict[str, str], bundle: bytes
) -> None:
    await _upload(client, admin, bundle, dry_run=True)
    assert await _count(db, AuditLog) == 0

    await _upload(client, admin, bundle)

    entry = (await db.execute(select(AuditLog).where(AuditLog.action == "catalog_bundle"))).scalar_one()
    assert entry.actor_id is not None
    assert entry.after == {"update_existing": False}


@pytest.mark.parametrize(("content", "status"), [("bundle", 200), ("incomplete_bundle", 400)])
async def test_the_uploaded_file_is_removed_again(
    client: AsyncClient,
    admin: dict[str, str],
    workspace: Path,
    request: pytest.FixtureRequest,
    content: str,
    status: int,
) -> None:
    res = await _upload(client, admin, request.getfixturevalue(content))

    assert res.status_code == status
    assert _names(workspace) == []


async def test_upload_needs_the_catalog_permission(client: AsyncClient, db: AsyncSession) -> None:
    reader = headers_for(await make_staff(db, ["products.read"]))

    assert (await _upload(client, reader, b"x")).status_code == 403
    assert (await _upload(client, {}, b"x")).status_code == 401
