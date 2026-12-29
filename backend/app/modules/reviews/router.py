"""Product reviews & Q&A endpoints (storefront + admin moderation)."""

from fastapi import APIRouter, Depends, Query

from app.core.deps import CurrentUser, DbSession, OptionalUser, require_permissions
from app.core.rate_limit import ip_limiter
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.modules.reviews import service
from app.modules.reviews.schemas import (
    AdminQuestionOut,
    AdminReviewOut,
    ModerationStatus,
    MyReviewOut,
    QuestionCreate,
    QuestionModerate,
    QuestionOut,
    ReviewCreate,
    ReviewModerate,
    ReviewOut,
)
from app.modules.users.models import User

QUESTION_IP_LIMIT = 10
REVIEW_IP_LIMIT = 20
LIMIT_WINDOW_SECONDS = 3600

router = APIRouter(prefix="/products/{slug}", tags=["reviews"])
admin_router = APIRouter(prefix="/admin", tags=["admin-reviews"])
_moderator = require_permissions("reviews.moderate")


@router.get("/reviews", response_model=ApiResponse[list[ReviewOut]])
async def list_reviews(slug: str, db: DbSession, params: PageParams = Depends()) -> dict:
    items, total, facets = await service.list_published_reviews(db, slug, params.offset, params.limit)
    return paged(items, params, total, facets)


@router.post(
    "/reviews",
    response_model=ApiResponse[MyReviewOut],
    status_code=201,
    dependencies=[Depends(ip_limiter("reviews", REVIEW_IP_LIMIT, LIMIT_WINDOW_SECONDS))],
)
async def create_review(slug: str, body: ReviewCreate, user: CurrentUser, db: DbSession) -> dict:
    return ok(await service.create_review(db, user, slug, body))


@router.get("/questions", response_model=ApiResponse[list[QuestionOut]])
async def list_questions(slug: str, db: DbSession, params: PageParams = Depends()) -> dict:
    items, total = await service.list_published_questions(db, slug, params.offset, params.limit)
    return paged(items, params, total)


@router.post(
    "/questions",
    response_model=ApiResponse[QuestionOut],
    status_code=201,
    dependencies=[Depends(ip_limiter("questions", QUESTION_IP_LIMIT, LIMIT_WINDOW_SECONDS))],
)
async def ask_question(slug: str, body: QuestionCreate, user: OptionalUser, db: DbSession) -> dict:
    return ok(await service.ask_question(db, user, slug, body))


@admin_router.get("/reviews", response_model=ApiResponse[list[AdminReviewOut]])
async def admin_list_reviews(
    db: DbSession,
    params: PageParams = Depends(),
    status: ModerationStatus | None = None,
    rating: int | None = Query(None, ge=1, le=5),
    _: User = Depends(_moderator),
) -> dict:
    items, total = await service.admin_list_reviews(db, status, rating, params.offset, params.limit)
    return paged(items, params, total)


@admin_router.patch("/reviews/{review_id}", response_model=ApiResponse[AdminReviewOut])
async def admin_moderate_review(
    review_id: int, body: ReviewModerate, db: DbSession, user: User = Depends(_moderator)
) -> dict:
    return ok(await service.moderate_review(db, review_id, body, user.id))


@admin_router.get("/questions", response_model=ApiResponse[list[AdminQuestionOut]])
async def admin_list_questions(
    db: DbSession,
    params: PageParams = Depends(),
    status: ModerationStatus | None = None,
    unanswered: bool | None = None,
    _: User = Depends(_moderator),
) -> dict:
    items, total = await service.admin_list_questions(
        db, status, params.offset, params.limit, unanswered=unanswered
    )
    return paged(items, params, total)


@admin_router.patch("/questions/{question_id}", response_model=ApiResponse[AdminQuestionOut])
async def admin_moderate_question(
    question_id: int, body: QuestionModerate, db: DbSession, user: User = Depends(_moderator)
) -> dict:
    return ok(await service.moderate_question(db, question_id, body, user.id))


routers: tuple[APIRouter, ...] = (router, admin_router)
