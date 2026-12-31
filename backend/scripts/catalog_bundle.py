"""Verify, package and install a scraped catalog (JSON + media files) for deployment.

Usage (local, after scripts.scrape_brashopbd):
    .venv/bin/python -m scripts.catalog_bundle verify
    .venv/bin/python -m scripts.catalog_bundle build --out shecozy-catalog.tar.gz

Usage (server, inside the api container):
    python -m scripts.catalog_bundle install shecozy-catalog.tar.gz [--dry-run] [--update-existing]
    python -m scripts.catalog_bundle import [--dry-run] [--update-existing]   # data already scraped here
    python -m scripts.catalog_bundle install-dir datastored   # folder shipped in the image (every deploy)

Existing products, blog posts and pages are left untouched unless --update-existing is given. The data was
copied from another shop, so everything arrives unpublished and nothing on sale is overwritten.
"""

from __future__ import annotations

import argparse
import asyncio
import filecmp
import hashlib
import json
import logging
import mimetypes
import os
import gzip
import shutil
import sys
import tarfile
import zlib
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any

logger = logging.getLogger("catalog_bundle")

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = BACKEND_DIR / "data" / "scraped"
MEDIA_URL_PREFIX = "/media/"
BUNDLE_DATA_PREFIX = PurePosixPath("data/scraped")
BUNDLE_MEDIA_PREFIX = PurePosixPath("media/scraped")
MAX_ISSUES_SHOWN = 10


class BundleError(Exception):
    """Raised when a scrape is incomplete or a bundle is unsafe/invalid."""


@dataclass(frozen=True)
class VerifyReport:
    product_count: int
    media_ref_count: int
    remote_image_count: int
    missing_files: tuple[str, ...]
    products_without_images: tuple[str, ...]
    products_without_price: tuple[str, ...]
    faq_count: int = 0

    @property
    def is_ok(self) -> bool:
        return not (self.missing_files or self.products_without_images or self.products_without_price)


def _iter_strings(node: Any) -> Iterator[str]:
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for value in node.values():
            yield from _iter_strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from _iter_strings(value)


def _load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise BundleError(f"cannot read {path}: {exc}") from exc


def collect_media_refs(data_dir: Path) -> set[str]:
    """Every '/media/...' path referenced anywhere in the scraped JSON files."""
    return {
        s
        for json_file in sorted(data_dir.glob("*.json"))
        for s in _iter_strings(_load_json(json_file))
        if s.startswith(MEDIA_URL_PREFIX)
    }


def _media_file(media_root: Path, ref: str) -> Path:
    return media_root / ref.removeprefix(MEDIA_URL_PREFIX)


def verify_scrape(data_dir: Path, media_root: Path) -> VerifyReport:
    products_path = data_dir / "products.json"
    if not products_path.is_file():
        raise BundleError(f"{products_path} not found; run scripts.scrape_brashopbd first")
    products = _load_json(products_path)
    faqs_path = data_dir / "faqs.json"
    faqs = _load_json(faqs_path) if faqs_path.is_file() else []
    refs = collect_media_refs(data_dir)
    images = [img for p in products for img in p.get("images", [])]
    return VerifyReport(
        product_count=len(products),
        media_ref_count=len(refs),
        remote_image_count=sum(1 for img in images if not img.startswith(MEDIA_URL_PREFIX)),
        missing_files=tuple(sorted(r for r in refs if not _media_file(media_root, r).is_file())),
        products_without_images=tuple(p["slug"] for p in products if not p.get("images")),
        products_without_price=tuple(p["slug"] for p in products if not p.get("price")),
        faq_count=len(faqs),
    )


def format_report(report: VerifyReport) -> str:
    lines = [
        f"products={report.product_count} faqs={report.faq_count} media_refs={report.media_ref_count} "
        f"remote_images={report.remote_image_count}",
    ]
    for label, items in (
        ("missing files", report.missing_files),
        ("products without images", report.products_without_images),
        ("products without price", report.products_without_price),
    ):
        if items:
            shown = ", ".join(items[:MAX_ISSUES_SHOWN])
            more = f" (+{len(items) - MAX_ISSUES_SHOWN} more)" if len(items) > MAX_ISSUES_SHOWN else ""
            lines.append(f"{label}: {len(items)} -> {shown}{more}")
    return "\n".join(lines)


def build_bundle(data_dir: Path, media_root: Path, out_path: Path) -> VerifyReport:
    """Package JSON + referenced media into a tar.gz. Refuses to package an incomplete scrape."""
    report = verify_scrape(data_dir, media_root)
    if report.missing_files:
        raise BundleError(f"{len(report.missing_files)} media files missing:\n{format_report(report)}")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(out_path, "w:gz") as tar:
        for json_file in sorted(data_dir.glob("*.json")):
            tar.add(json_file, arcname=str(BUNDLE_DATA_PREFIX / json_file.name))
        for ref in sorted(collect_media_refs(data_dir)):
            rel = PurePosixPath(ref.removeprefix(MEDIA_URL_PREFIX))
            tar.add(_media_file(media_root, ref), arcname=str(PurePosixPath("media") / rel))
    return report


def _safe_target(member: tarfile.TarInfo, data_dest: Path, media_root: Path) -> Path:
    name = PurePosixPath(member.name)
    is_unsafe = not (member.isfile() or member.isdir()) or name.is_absolute() or ".." in name.parts
    if is_unsafe:
        raise BundleError(f"unsafe bundle member: {member.name!r}")
    if name.is_relative_to(BUNDLE_DATA_PREFIX):
        return data_dest / name.relative_to(BUNDLE_DATA_PREFIX)
    if name.is_relative_to(BUNDLE_MEDIA_PREFIX):
        return media_root / name.relative_to(PurePosixPath("media"))
    raise BundleError(f"unsafe bundle member (unexpected location): {member.name!r}")


def extract_bundle(bundle: Path, data_dest: Path, media_root: Path) -> int:
    """Extract only regular files under data/scraped/ and media/scraped/. Validates every member first."""
    try:
        return _extract(bundle, data_dest, media_root)
    except (tarfile.TarError, EOFError, zlib.error, gzip.BadGzipFile) as exc:
        raise BundleError("the file is damaged or is not a .tar.gz bundle") from exc


def _extract(bundle: Path, data_dest: Path, media_root: Path) -> int:
    with tarfile.open(bundle, "r:gz") as tar:
        targets = [(m, _safe_target(m, data_dest, media_root)) for m in tar.getmembers()]
        written = 0
        for member, target in targets:
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            source = tar.extractfile(member)
            if source is None:
                raise BundleError(f"cannot read bundle member {member.name!r}")
            target.parent.mkdir(parents=True, exist_ok=True)
            with source, target.open("wb") as dst:
                shutil.copyfileobj(source, dst)
            written += 1
    return written


def copy_media(source: Path, media_root: Path) -> int:
    """Copy new or changed files from source into media_root. Never deletes, so admin uploads are kept."""
    copied = 0
    for src in sorted(p for p in source.rglob("*") if p.is_file()):
        target = media_root / src.relative_to(source)
        if target.is_file() and filecmp.cmp(src, target, shallow=False):
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(f"{target.name}.part")
        shutil.copyfile(src, partial)
        os.replace(partial, target)  # atomic: the API never serves a half-written image
        copied += 1
    return copied


async def index_media_assets(
    db: Any, data_dir: Path, media_root: Path, *, source: str = "datastored"
) -> int:
    """Upsert database metadata rows in media_assets for every local media file referenced in data_dir."""
    from sqlalchemy.dialects.postgresql import insert as pg_insert

    from app.modules.content.models import MediaAsset

    rows: list[dict[str, Any]] = []
    for ref in sorted(collect_media_refs(data_dir)):
        path = _media_file(media_root, ref)
        if not path.is_file():
            continue
        rel = ref.removeprefix(MEDIA_URL_PREFIX)
        parent = str(PurePosixPath(rel).parent)
        folder = "misc" if parent in ("", ".") else parent
        raw = path.read_bytes()
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        rows.append(
            {
                "url": ref[:500],
                "relative_path": rel[:500],
                "folder": folder[:120],
                "content_type": content_type[:100],
                "size_bytes": len(raw),
                "sha256": hashlib.sha256(raw).hexdigest(),
                "source": source[:20],
            }
        )

    batch_size = 500
    for start in range(0, len(rows), batch_size):
        batch = rows[start : start + batch_size]
        stmt = pg_insert(MediaAsset).values(batch)
        stmt = stmt.on_conflict_do_update(
            index_elements=[MediaAsset.url],
            set_={
                "relative_path": stmt.excluded.relative_path,
                "folder": stmt.excluded.folder,
                "content_type": stmt.excluded.content_type,
                "size_bytes": stmt.excluded.size_bytes,
                "sha256": stmt.excluded.sha256,
                "source": stmt.excluded.source,
            },
        )
        await db.execute(stmt)
    return len(rows)


async def record_sync_status(
    *,
    state: str,
    stage: str,
    source: str,
    exit_code: int,
    message: str,
    media_root: str | None = None,
    log_tail: str | None = None,
    run_id: int | None = None,
) -> int:
    """Create or update a CatalogSyncRun row in PostgreSQL and return its ID."""
    from app.core.db import Base, SessionFactory, ensure_extensions
    from app.modules.content.models import CatalogSyncRun

    now = datetime.now(UTC)
    finished = now if state in ("succeeded", "failed") else None
    async with SessionFactory() as db:
        conn = await db.connection()
        await ensure_extensions(conn)
        await conn.run_sync(Base.metadata.create_all)
        run = await db.get(CatalogSyncRun, run_id) if run_id is not None else None
        if run is None:
            run = CatalogSyncRun(
                state=state[:20],
                stage=stage[:40],
                source=source[:20],
                exit_code=exit_code,
                message=message[:500],
                media_root=media_root[:500] if media_root else None,
                log_tail=log_tail,
                started_at=now,
                finished_at=finished,
            )
            db.add(run)
            await db.flush()
        else:
            run.state = state[:20]
            run.stage = stage[:40]
            run.exit_code = exit_code
            run.message = message[:500]
            if media_root:
                run.media_root = media_root[:500]
            if log_tail is not None:
                run.log_tail = log_tail
            if finished is not None:
                run.finished_at = finished
        await db.commit()
        return int(run.id)


async def _import(
    data_dir: Path,
    replace_demo: bool,
    dry_run: bool,
    update_existing: bool,
    media_root: Path | None = None,
    media_source: str = "datastored",
) -> dict[str, int]:
    # Imported lazily so verify/build/extract work without a database.
    from app.core.config import get_settings
    from app.core.db import Base, SessionFactory, ensure_extensions
    from scripts.import_scraped import import_scraped_data, invalidate_storefront_caches

    resolved_media_root = media_root or Path(get_settings().media_root)
    async with SessionFactory() as db:
        conn = await db.connection()
        await ensure_extensions(conn)
        await conn.run_sync(Base.metadata.create_all)  # mirrors entrypoint.sh bootstrap; no-op if present
        summary = await import_scraped_data(
            db, data_dir=data_dir, replace_demo=replace_demo, update_existing=update_existing, publish=False
        )
        summary["media_assets_indexed"] = await index_media_assets(
            db, data_dir, resolved_media_root, source=media_source
        )
        if dry_run:
            await db.rollback()
        else:
            await db.commit()
    if not dry_run:
        await invalidate_storefront_caches()
    return summary


def _cmd_verify(args: argparse.Namespace) -> int:
    report = verify_scrape(args.data_dir, args.media_root)
    logger.info(format_report(report))
    return 0 if report.is_ok else 1


def _cmd_build(args: argparse.Namespace) -> int:
    report = build_bundle(args.data_dir, args.media_root, args.out)
    logger.info(format_report(report))
    logger.info("bundle written: %s (%.1f MB)", args.out, args.out.stat().st_size / 1e6)
    return 0


def _verify_then_import(args: argparse.Namespace) -> int:
    report = verify_scrape(args.data_dir, args.media_root)
    logger.info(format_report(report))
    if report.missing_files:
        raise BundleError(f"{len(report.missing_files)} media files missing; aborting import")
    summary = asyncio.run(
        _import(
            args.data_dir,
            args.replace_demo,
            args.dry_run,
            args.update_existing,
            media_root=args.media_root,
        )
    )
    logger.info("%s import: %s", "DRY-RUN (rolled back)" if args.dry_run else "COMMITTED", summary)
    return 0


def _cmd_record_status(args: argparse.Namespace) -> int:
    log_tail: str | None = None
    if args.log_file and args.log_file.is_file():
        lines = args.log_file.read_text(encoding="utf-8", errors="replace").splitlines()
        log_tail = "\n".join(lines[-40:])
    run_id = asyncio.run(
        record_sync_status(
            state=args.state,
            stage=args.stage,
            source=args.source,
            exit_code=args.exit_code,
            message=args.message,
            media_root=str(args.media_root),
            log_tail=log_tail,
            run_id=args.run_id,
        )
    )
    print(run_id)
    return 0


def _cmd_install(args: argparse.Namespace) -> int:
    written = extract_bundle(args.bundle, args.data_dir, args.media_root)
    logger.info("extracted %d files", written)
    return _verify_then_import(args)


def _cmd_install_dir(args: argparse.Namespace) -> int:
    data_dir, media_dir = args.source / "data", args.source / "media"
    if not data_dir.is_dir() or not media_dir.is_dir():
        raise BundleError(f"{args.source} must contain data/ and media/ folders")
    logger.info("copied %d new or changed media files", copy_media(media_dir, args.media_root))
    return _verify_then_import(argparse.Namespace(**{**vars(args), "data_dir": data_dir}))


def _add_import_flags(cmd: argparse.ArgumentParser) -> None:
    cmd.add_argument("--dry-run", action="store_true", help="Import inside a transaction, then roll back.")
    cmd.add_argument("--replace-demo", action="store_true", help="Remove seed demo products first.")
    cmd.add_argument(
        "--update-existing",
        action="store_true",
        help="Overwrite existing products/prices/blogs/pages from the source (default: add new only).",
    )


def _parser() -> argparse.ArgumentParser:
    from app.core.config import get_settings  # media_root honours UPLOAD_DIR on the server

    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--media-root", type=Path, default=Path(get_settings().media_root))
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("verify").set_defaults(func=_cmd_verify)
    build = sub.add_parser("build")
    build.add_argument("--out", type=Path, default=Path("shecozy-catalog.tar.gz"))
    build.set_defaults(func=_cmd_build)
    install = sub.add_parser("install", help="Extract a bundle, then import it.")
    install.add_argument("bundle", type=Path)
    _add_import_flags(install)
    install.set_defaults(func=_cmd_install)
    install_dir = sub.add_parser("install-dir", help="Copy a data/ + media/ folder in, then import it.")
    install_dir.add_argument("source", type=Path)
    _add_import_flags(install_dir)
    install_dir.set_defaults(func=_cmd_install_dir)
    import_cmd = sub.add_parser(
        "import", help="Import --data-dir as-is (after scrape_brashopbd on this host)."
    )
    _add_import_flags(import_cmd)
    import_cmd.set_defaults(func=_verify_then_import)
    rec = sub.add_parser("record-status", help="Record a catalog sync run status row in PostgreSQL.")
    rec.add_argument("--run-id", type=int, default=None)
    rec.add_argument("--state", required=True)
    rec.add_argument("--stage", required=True)
    rec.add_argument("--source", default="startup")
    rec.add_argument("--exit-code", type=int, default=0)
    rec.add_argument("--message", default="")
    rec.add_argument("--log-file", type=Path, default=None)
    rec.set_defaults(func=_cmd_record_status)
    return parser


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    args = _parser().parse_args()
    try:
        sys.exit(args.func(args))
    except BundleError as exc:
        logger.error("%s", exc)
        sys.exit(2)


if __name__ == "__main__":
    main()
