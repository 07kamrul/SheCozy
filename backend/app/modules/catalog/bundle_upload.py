"""Load a catalogue bundle that staff upload in admin. Everything in it arrives unpublished."""

import tempfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.errors import AppError
from app.modules.content.models import CatalogSyncRun

CHUNK_BYTES = 1024 * 1024


async def load_bundle(
    db: AsyncSession, file: UploadFile, actor_id: int, *, update_existing: bool, dry_run: bool
) -> dict[str, Any]:
    """Import a bundle made by scripts.catalog_bundle. A dry run reports the same but saves no rows."""
    # Imported here because scripts/ is not part of the app package, and nothing else in the API needs it.
    from scripts.catalog_bundle import index_media_assets
    from scripts.import_scraped import import_scraped_data, invalidate_storefront_caches

    media_root = Path(get_settings().media_root)
    started_at = datetime.now(UTC)
    with tempfile.TemporaryDirectory(prefix="shecozy-bundle-") as tmp:
        bundle, data_dir = Path(tmp) / "catalog.tar.gz", Path(tmp) / "scraped"
        with bundle.open("wb") as out:
            while chunk := await file.read(CHUNK_BYTES):
                out.write(chunk)
        extracted = _unpack(bundle, data_dir, media_root)
        imported = await import_scraped_data(
            db, data_dir=data_dir, replace_demo=False, update_existing=update_existing, publish=False
        )
        indexed = await index_media_assets(db, data_dir, media_root, source="bundle")
        summary = {**imported, "media_assets_indexed": indexed}
        if dry_run:
            await db.rollback()
        else:
            db.add(_finished_run(media_root, summary, started_at))
            after = {"update_existing": update_existing}
            record_audit(db, actor_id, "catalog_bundle", "catalog", None, after=after)
            await db.commit()
            await invalidate_storefront_caches()
    return {"extracted_files": extracted, "dry_run": dry_run, "summary": summary}


def _unpack(bundle: Path, data_dir: Path, media_root: Path) -> int:
    """Put the pictures below media_root and the rest into data_dir. Returns the number of files."""
    from scripts.catalog_bundle import BundleError, extract_bundle, verify_scrape

    try:
        extracted = extract_bundle(bundle, data_dir, media_root)
        report = verify_scrape(data_dir, media_root)
        if report.missing_files:
            raise BundleError(f"{len(report.missing_files)} media files missing")
    except BundleError as exc:
        raise AppError(str(exc), code="INVALID_BUNDLE") from exc
    return extracted


def _finished_run(media_root: Path, summary: dict[str, int], started_at: datetime) -> CatalogSyncRun:
    return CatalogSyncRun(
        state="succeeded",
        stage="done",
        source="bundle",
        exit_code=0,
        message="Uploaded catalog bundle imported successfully",
        media_root=str(media_root),
        summary=summary,
        started_at=started_at,
        finished_at=datetime.now(UTC),
    )
