"""Removes the image files that were copied from another shop, and closes their public folder.

The images are backed up first, and only removed when the backup matches them. Products, orders and your own
photos are not changed. Drafts that still need your photos, and items in old orders, show a placeholder.
The folder stays closed, so the links do not work again if the images are ever copied back.

Run scripts.refresh_store --apply first. Then:
     python -m scripts.remove_copied_images                                 (shows what would be removed)
     python -m scripts.remove_copied_images --backup-dir /backups --apply

How to run this on the server and how to undo it: docs/15-catalog-import-runbook.md.
"""

import argparse
import asyncio
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.db import SessionFactory
from app.core.media_files import CLOSED_MARKER
from app.modules.catalog.copied_content import COPIED_MEDIA_FOLDER
from app.modules.catalog.models import ProductImage
from app.modules.content.models import MediaAsset
from app.modules.orders.models import OrderItem
from scripts.copied_image_uses import holds_copied_image, public_uses
from scripts.copied_images_backup import BackupError, save_backup
from scripts.import_scraped import BACKEND_DIR
from scripts.refresh_report import Change, named, note, report

CODE_COPY = BACKEND_DIR / "datastored"
# Files that Docker and Podman put inside a container, and the list of folders that are mounted into it.
CONTAINER_FILES = (Path("/.dockerenv"), Path("/run/.containerenv"))
MOUNTS = Path("/proc/self/mountinfo")
MOUNT_POINT_FIELD = 4
REMOVED = "remove_copied_images"
UNTOUCHED = "Nothing was removed."
CACHES = (
    "Browsers that showed these images may keep them for up to 7 days. If you use Cloudflare or another "
    "CDN, purge its cache now."
)


def _is_lost_with_the_container(folder: Path) -> bool:
    if not any(file.exists() for file in CONTAINER_FILES):
        return False
    points = [Path(line.split()[MOUNT_POINT_FIELD]) for line in MOUNTS.read_text().splitlines()]
    return not any(folder.is_relative_to(point) for point in points if point != Path("/"))


def _checked_backup_dir(folder: Path | None, media_root: Path) -> Path:
    if folder is None:
        raise SystemExit(f"{UNTOUCHED} Say where to save the backup: --backup-dir /backups")
    folder = folder.resolve()
    if folder.is_relative_to(media_root):
        raise SystemExit(f"{UNTOUCHED} {folder} is public, so anyone could download the backup from it.")
    if _is_lost_with_the_container(folder):
        raise SystemExit(
            f"{UNTOUCHED} {folder} is inside the container, so the backup would be lost with it. Mount a "
            'folder of the server: docker compose run --rm --user root -v "$PWD/backups:/backups" api ...'
        )
    return folder


def _copied_folder() -> Path:
    folder = Path(get_settings().media_root).resolve() / COPIED_MEDIA_FOLDER
    if folder.resolve().is_relative_to(CODE_COPY.resolve()):
        raise SystemExit(f"{UNTOUCHED} {folder} belongs to the code. Point UPLOAD_DIR somewhere else.")
    return folder


def _images_in(folder: Path) -> list[Path]:
    return sorted(path for path in folder.rglob("*") if path.is_file() and path.name != CLOSED_MARKER)


async def _index_rows(db: AsyncSession) -> list[Mapping[str, Any]]:
    rows = await db.execute(select(MediaAsset.__table__).where(holds_copied_image(MediaAsset.url)))
    return [dict(row) for row in rows.mappings()]


async def _count_with_copy(db: AsyncSession, column: Any, url: Any) -> int:
    counted = select(func.count(column.distinct())).where(holds_copied_image(url))
    return (await db.execute(counted)).scalar_one()


async def _plan(
    db: AsyncSession, folder: Path, images: Sequence[Path], index: Sequence[Mapping[str, Any]]
) -> list[Change]:
    products = await _count_with_copy(db, ProductImage.product_id, ProductImage.url)
    ordered = await _count_with_copy(db, OrderItem.id, OrderItem.image_url)
    megabytes = sum(path.stat().st_size for path in images) / 1e6
    is_open = not (folder / CLOSED_MARKER).exists()
    return [
        Change(len(images), f"copied images ({megabytes:.1f} MB) backed up and removed from {folder}"),
        Change(len(index), "entries removed from the list of stored images"),
        Change(int(is_open), "folder closed: its links stay dead, even if the images are copied back"),
        note(products, "products need your own photos before they can go on sale"),
        note(ordered, "items in existing orders show a placeholder picture; the orders do not change"),
    ]


async def _stop_if_still_shown(db: AsyncSession) -> None:
    shown = await public_uses(db)
    if shown:
        places = "\n".join(f"  {named(kind, names)}" for kind, names in shown.items())
        raise SystemExit(
            f"{UNTOUCHED} The website still shows copied images:\n{places}\n"
            'Run "python -m scripts.refresh_store --apply" first. If something is still listed after that, '
            "change its picture in the admin."
        )


def _close(folder: Path, backup: Path | None) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / CLOSED_MARKER).write_text(
        f"Images copied from another shop were removed from this folder on {datetime.now(UTC):%Y-%m-%d}.\n"
        "While this file exists, nothing in this folder is served.\n"
        f"Backup: {backup.name if backup else 'none, there were no images'}\n",
        encoding="utf-8",
    )


def _remove(images: Sequence[Path]) -> None:
    for image in images:
        try:
            image.unlink(missing_ok=True)
        except OSError as exc:
            raise SystemExit(
                f"The links are closed and the backup is complete, but {image} could not be removed: "
                f"{exc.strerror}. Fix that and run this again."
            ) from exc


async def _apply(
    db: AsyncSession,
    folder: Path,
    backup_dir: Path,
    images: Sequence[Path],
    index: Sequence[Mapping[str, Any]],
) -> None:
    try:
        backup = save_backup(backup_dir, folder.parent, images, index) if images or index else None
        _close(folder, backup)  # first, so no link works while the files are being removed
    except (OSError, BackupError) as exc:
        raise SystemExit(f"{UNTOUCHED} {exc}") from exc
    _remove(images)
    if backup:
        await db.execute(delete(MediaAsset).where(holds_copied_image(MediaAsset.url)))
        record_audit(db, None, REMOVED, "media", None, after={"images": len(images), "backup": backup.name})
        await db.commit()
        print(f"Backup, checked: {backup}")
    print(f"Done. {CACHES}")


async def main(apply: bool = False, backup_dir: Path | None = None) -> None:
    folder = _copied_folder()
    async with SessionFactory() as db:
        images, index = _images_in(folder), await _index_rows(db)
        print("" if apply else "PREVIEW\n")
        print(report(await _plan(db, folder, images, index)))
        await _stop_if_still_shown(db)
        if apply:
            await _apply(db, folder, _checked_backup_dir(backup_dir, folder.parent), images, index)
        else:
            print(f"{UNTOUCHED} To do it, run this again with --backup-dir /backups --apply.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Back up and remove the images copied from another shop.")
    parser.add_argument("--backup-dir", type=Path, help="Where to save the backup. Not in the public folder.")
    parser.add_argument("--apply", action="store_true", help="Really remove them. Needs --backup-dir.")
    options = parser.parse_args()
    asyncio.run(main(apply=options.apply, backup_dir=options.backup_dir))
