"""Search endpoints: typeahead suggestions, image search and admin re-embedding."""

from fastapi import APIRouter, Depends, File, Query, UploadFile

from app.core.deps import DbSession, require_permissions
from app.core.rate_limit import ip_limiter
from app.core.responses import ApiResponse, ok
from app.modules.search import service
from app.modules.search.schemas import ImageMatch, ReindexOut, SuggestOut
from app.modules.users.models import User

IMAGE_SEARCH_LIMIT = 10
IMAGE_SEARCH_WINDOW = 60

router = APIRouter(prefix="/search", tags=["search"])
admin_router = APIRouter(prefix="/admin/search", tags=["admin-search"])


@router.get("/suggest", response_model=ApiResponse[SuggestOut])
async def suggest(db: DbSession, q: str = Query(min_length=2, max_length=100)) -> dict:
    return ok(await service.suggest(db, q))


@router.post(
    "/image",
    response_model=ApiResponse[list[ImageMatch]],
    dependencies=[Depends(ip_limiter("image_search", IMAGE_SEARCH_LIMIT, IMAGE_SEARCH_WINDOW))],
)
async def image_search(db: DbSession, file: UploadFile = File(...)) -> dict:
    data = await file.read(service.MAX_UPLOAD_BYTES + 1)
    return ok(await service.image_search(db, data, file.content_type))


@admin_router.post("/reindex", response_model=ApiResponse[ReindexOut], status_code=202)
async def reindex(db: DbSession, _: User = Depends(require_permissions("products.write"))) -> dict:
    return ok(ReindexOut(queued=await service.reindex_all(db)))


routers: tuple[APIRouter, ...] = (router, admin_router)
