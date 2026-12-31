"""FastAPI application for SheCozy VideoMaker: puts the settings, limits, folders and routes together."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.body_limit import BodyLimitMiddleware
from app.config import Settings, get_settings
from app.jobs import WorkFolders
from app.limits import UsageLimits
from app.routes import STATIC_DIR, router
from app.security import SafetyHeadersMiddleware, StaffAccessMiddleware
from app.services.reel_service import ReelService, build_router
from model.tryon_types import MODEL_DIR, load_model_manifest

logger = logging.getLogger("videomaker.app")

CLEAN_UP_SECONDS = 60


async def _clean_up_regularly(folders: WorkFolders) -> None:
    while True:
        await asyncio.sleep(CLEAN_UP_SECONDS)
        try:
            await folders.clean_up()
        except OSError:
            logger.exception("Timed clean-up failed; it will be tried again")


def _check_model_pictures() -> None:
    pictures = [MODEL_DIR / avatar["file"] for avatar in load_model_manifest()["avatars"]]
    missing = [picture.name for picture in pictures if not picture.is_file()]
    if missing:
        raise RuntimeError(f"Pictures of the studio model are missing: {', '.join(missing)}")


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    _check_model_pictures()
    engine = build_router(app.state.settings).status()
    logger.info("Model %s %s, engine: %s", engine.model_id, engine.model_version, engine.active_backend)
    folders: WorkFolders = app.state.folders
    await folders.clean_up()
    regular_clean_up = asyncio.create_task(_clean_up_regularly(folders))
    try:
        yield
    finally:
        regular_clean_up.cancel()
        with suppress(asyncio.CancelledError):
            await regular_clean_up
        await folders.close()


def create_app(settings_override: Settings | None = None) -> FastAPI:
    settings = settings_override or get_settings()
    app = FastAPI(
        title="SheCozy VideoMaker",
        version="2.0.0",
        lifespan=_lifespan,
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
        openapi_url=None if settings.is_production else "/openapi.json",
    )
    folders = WorkFolders(settings.tmp_path, keep_seconds=settings.vm_job_ttl_seconds)
    limits = UsageLimits(
        parallel_jobs=settings.vm_max_parallel_jobs,
        reels_per_hour=settings.vm_max_reels_per_hour,
        paid_calls_per_day=settings.vm_max_paid_calls_per_day,
    )
    app.state.settings = settings
    app.state.folders = folders
    app.state.reels = ReelService(settings, folders, limits)

    # The last one added runs first: headers, then login, then the size of the upload.
    app.add_middleware(BodyLimitMiddleware, max_upload_mb=settings.vm_max_upload_mb)
    app.add_middleware(StaffAccessMiddleware, settings=settings)
    app.add_middleware(SafetyHeadersMiddleware)

    app.include_router(router)
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
    return app
