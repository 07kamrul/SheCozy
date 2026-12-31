"""Storefront CMS endpoints, admin content management and affiliate endpoints."""

from typing import Literal

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cached_response import cached_json
from app.core.config import get_settings
from app.core.crud import crud_router
from app.core.deps import CurrentUser, DbSession, get_current_staff, require_permissions
from app.core.rate_limit import ip_limiter
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.modules.content import affiliates, service
from app.modules.content.caching import CONTENT, invalidate_content_cache
from app.modules.content.models import BlogCategory, Expense, Faq, Page
from app.modules.content.schemas import (
    SETTING_KEY_PATTERN,
    AdminBlogPostOut,
    AffiliateApplicationOut,
    AffiliateApplyIn,
    AffiliateApproveIn,
    AppConfigOut,
    BlogCategoryCreate,
    BlogCategoryOut,
    BlogCategoryUpdate,
    BlogPostCreate,
    BlogPostOut,
    BlogPostSummary,
    BlogPostUpdate,
    ContactIn,
    ExpenseCreate,
    ExpenseOut,
    ExpenseUpdate,
    FaqCreate,
    FaqGroupOut,
    FaqOut,
    FaqUpdate,
    MyAffiliateOut,
    NewsletterIn,
    NewsletterSubscriberOut,
    PageCreate,
    PageOut,
    PageUpdate,
    SettingIn,
    SettingOut,
    StorefrontOut,
)
from app.modules.users.models import User

CONTACT_IP_LIMIT = 5
CONTACT_IP_WINDOW = 3600
NEWSLETTER_IP_LIMIT = 10
NEWSLETTER_IP_WINDOW = 3600

public_router = APIRouter(tags=["content"])
admin_router = APIRouter(prefix="/admin", tags=["admin-content"])
affiliate_router = APIRouter(tags=["affiliates"])
SettingKey = Path(pattern=SETTING_KEY_PATTERN)


# --- Public ---
@public_router.get("/pages/{slug}", response_model=ApiResponse[PageOut])
async def get_page(slug: str, request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(PageOut.model_validate(await service.get_active_page(db, slug)))

    return await cached_json(request, CONTENT, ApiResponse[PageOut], load)


@public_router.get("/faqs", response_model=ApiResponse[list[FaqGroupOut]])
async def list_faqs(request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(await service.grouped_faqs(db))

    return await cached_json(request, CONTENT, ApiResponse[list[FaqGroupOut]], load)


@public_router.get("/blog/posts", response_model=ApiResponse[list[BlogPostSummary]])
async def list_posts(
    request: Request,
    params: PageParams = Depends(),
    category: str | None = Query(None, max_length=120),
    q: str | None = Query(None, max_length=100),
) -> Response:
    async def load(db: AsyncSession) -> dict:
        rows, total = await service.list_published_posts(db, category, params.offset, params.limit, q=q)
        return paged([BlogPostSummary.model_validate(r) for r in rows], params, total)

    return await cached_json(request, CONTENT, ApiResponse[list[BlogPostSummary]], load, params, category, q)


@public_router.get("/blog/posts/{slug}", response_model=ApiResponse[BlogPostOut])
async def get_post(slug: str, request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(BlogPostOut.model_validate(await service.get_published_post(db, slug)))

    return await cached_json(request, CONTENT, ApiResponse[BlogPostOut], load)


@public_router.get("/blog/categories", response_model=ApiResponse[list[BlogCategoryOut]])
async def list_blog_categories(request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok([BlogCategoryOut.model_validate(c) for c in await service.list_blog_categories(db)])

    return await cached_json(request, CONTENT, ApiResponse[list[BlogCategoryOut]], load)


@public_router.post(
    "/newsletter",
    response_model=ApiResponse[None],
    dependencies=[Depends(ip_limiter("newsletter", NEWSLETTER_IP_LIMIT, NEWSLETTER_IP_WINDOW))],
)
async def subscribe_newsletter(body: NewsletterIn, db: DbSession) -> dict:
    await service.subscribe(db, body.email)
    return ok()


@public_router.post(
    "/contact",
    response_model=ApiResponse[None],
    status_code=202,
    dependencies=[Depends(ip_limiter("contact", CONTACT_IP_LIMIT, CONTACT_IP_WINDOW))],
)
async def contact(body: ContactIn, db: DbSession) -> dict:
    await service.submit_contact(db, body)
    return ok()


@public_router.get("/settings/public", response_model=ApiResponse[dict])
async def public_settings(request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(await service.public_settings(db))

    return await cached_json(request, CONTENT, ApiResponse[dict], load)


@public_router.get("/app/config", response_model=ApiResponse[AppConfigOut])
async def app_config(request: Request) -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(await service.app_config(db))

    return await cached_json(request, CONTENT, ApiResponse[AppConfigOut], load)


# --- Admin: blog posts (custom: slug + published_at + sanitization) ---
@admin_router.get("/blog/posts", response_model=ApiResponse[list[AdminBlogPostOut]])
async def admin_list_posts(
    db: DbSession,
    params: PageParams = Depends(),
    status: Literal["draft", "published"] | None = None,
    q: str | None = Query(None, max_length=100),
    _: User = Depends(require_permissions("content.read")),
) -> dict:
    rows, total = await service.admin_list_posts(db, status, q, params.offset, params.limit)
    return paged([AdminBlogPostOut.model_validate(r) for r in rows], params, total)


@admin_router.get("/blog/posts/{post_id}", response_model=ApiResponse[AdminBlogPostOut])
async def admin_get_post(
    post_id: int, db: DbSession, _: User = Depends(require_permissions("content.read"))
) -> dict:
    return ok(AdminBlogPostOut.model_validate(await service.get_post(db, post_id)))


@admin_router.post("/blog/posts", response_model=ApiResponse[AdminBlogPostOut], status_code=201)
async def admin_create_post(
    body: BlogPostCreate, db: DbSession, user: User = Depends(require_permissions("content.write"))
) -> dict:
    return ok(AdminBlogPostOut.model_validate(await service.create_post(db, body, user.id)))


@admin_router.patch("/blog/posts/{post_id}", response_model=ApiResponse[AdminBlogPostOut])
async def admin_update_post(
    post_id: int,
    body: BlogPostUpdate,
    db: DbSession,
    user: User = Depends(require_permissions("content.write")),
) -> dict:
    return ok(AdminBlogPostOut.model_validate(await service.update_post(db, post_id, body, user.id)))


@admin_router.delete("/blog/posts/{post_id}", response_model=ApiResponse[None])
async def admin_delete_post(
    post_id: int, db: DbSession, user: User = Depends(require_permissions("content.write"))
) -> dict:
    await service.delete_post(db, post_id, user.id)
    return ok()


# --- Admin: settings & newsletter ---
@admin_router.get("/storefront", response_model=ApiResponse[StorefrontOut])
async def admin_storefront(_: User = Depends(get_current_staff)) -> dict:
    return ok(StorefrontOut(url=get_settings().storefront_url.rstrip("/")))


@admin_router.get("/settings", response_model=ApiResponse[list[SettingOut]])
async def admin_list_settings(db: DbSession, _: User = Depends(require_permissions("settings.read"))) -> dict:
    return ok([SettingOut.model_validate(s) for s in await service.list_settings(db)])


@admin_router.get("/settings/{key}", response_model=ApiResponse[SettingOut])
async def admin_get_setting(
    db: DbSession, key: str = SettingKey, _: User = Depends(require_permissions("settings.read"))
) -> dict:
    return ok(SettingOut.model_validate(await service.get_setting(db, key)))


@admin_router.put("/settings/{key}", response_model=ApiResponse[SettingOut])
async def admin_put_setting(
    body: SettingIn,
    db: DbSession,
    key: str = SettingKey,
    user: User = Depends(require_permissions("settings.write")),
) -> dict:
    setting = await service.put_setting(db, key, body.value, body.is_public, user.id)
    return ok(SettingOut.model_validate(setting))


@admin_router.get("/newsletter", response_model=ApiResponse[list[NewsletterSubscriberOut]])
async def admin_list_newsletter(
    db: DbSession,
    params: PageParams = Depends(),
    q: str | None = Query(None, max_length=120, description="filter by email substring"),
    _: User = Depends(require_permissions("marketing.read")),
) -> dict:
    rows, total = await service.list_subscribers(db, q, params.offset, params.limit)
    return paged([NewsletterSubscriberOut.model_validate(r) for r in rows], params, total)


@admin_router.get("/newsletter/export", response_class=StreamingResponse)
async def admin_export_newsletter(
    db: DbSession, _: User = Depends(require_permissions("marketing.read"))
) -> StreamingResponse:
    return StreamingResponse(
        await service.newsletter_csv(db),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="newsletter-subscribers.csv"'},
    )


# --- Affiliates ---
@affiliate_router.post("/me/affiliate/apply", response_model=ApiResponse[MyAffiliateOut], status_code=201)
async def apply_affiliate(body: AffiliateApplyIn, user: CurrentUser, db: DbSession) -> dict:
    await affiliates.apply(db, user, body)
    return ok(await affiliates.my_affiliate(db, user))


@affiliate_router.get("/me/affiliate", response_model=ApiResponse[MyAffiliateOut])
async def my_affiliate(user: CurrentUser, db: DbSession) -> dict:
    return ok(await affiliates.my_affiliate(db, user))


@affiliate_router.get("/admin/affiliates", response_model=ApiResponse[list[AffiliateApplicationOut]])
async def admin_list_affiliates(
    db: DbSession,
    params: PageParams = Depends(),
    status: Literal["pending", "approved", "rejected"] | None = None,
    _: User = Depends(require_permissions("marketing.read")),
) -> dict:
    rows, total = await affiliates.list_applications(db, status, params.offset, params.limit)
    return paged(rows, params, total)


@affiliate_router.post(
    "/admin/affiliates/{application_id}/approve", response_model=ApiResponse[AffiliateApplicationOut]
)
async def admin_approve_affiliate(
    application_id: int,
    db: DbSession,
    body: AffiliateApproveIn | None = None,
    user: User = Depends(require_permissions("marketing.write")),
) -> dict:
    percent = body.commission_percent if body else None
    return ok(await affiliates.approve(db, application_id, percent, user.id))


@affiliate_router.post(
    "/admin/affiliates/{application_id}/reject", response_model=ApiResponse[AffiliateApplicationOut]
)
async def admin_reject_affiliate(
    application_id: int, db: DbSession, user: User = Depends(require_permissions("marketing.write"))
) -> dict:
    return ok(await affiliates.reject(db, application_id, user.id))


# --- Admin: simple CRUD resources ---
pages_admin = crud_router(
    model=Page,
    create_schema=PageCreate,
    update_schema=PageUpdate,
    out_schema=PageOut,
    prefix="/admin/pages",
    tag="Page",
    read_perm="content.read",
    write_perm="content.write",
    search_fields=("slug", "title_en"),
    html_fields=("content_en", "content_bn"),
    on_change=invalidate_content_cache,
)
faqs_admin = crud_router(
    model=Faq,
    create_schema=FaqCreate,
    update_schema=FaqUpdate,
    out_schema=FaqOut,
    prefix="/admin/faqs",
    tag="FAQ",
    read_perm="content.read",
    write_perm="content.write",
    search_fields=("question_en", "group"),
    order_by=Faq.sort_order,
    on_change=invalidate_content_cache,
)
blog_categories_admin = crud_router(
    model=BlogCategory,
    create_schema=BlogCategoryCreate,
    update_schema=BlogCategoryUpdate,
    out_schema=BlogCategoryOut,
    prefix="/admin/blog/categories",
    tag="Blog category",
    read_perm="content.read",
    write_perm="content.write",
    search_fields=("name", "slug"),
    on_change=invalidate_content_cache,
)
expenses_admin = crud_router(
    model=Expense,
    create_schema=ExpenseCreate,
    update_schema=ExpenseUpdate,
    out_schema=ExpenseOut,
    prefix="/admin/expenses",
    tag="Expense",
    read_perm="reports.finance",
    write_perm="finance.write",
    search_fields=("category", "note"),
    order_by=Expense.spent_on.desc(),
)

routers: tuple[APIRouter, ...] = (
    public_router,
    admin_router,
    affiliate_router,
    pages_admin,
    faqs_admin,
    blog_categories_admin,
    expenses_admin,
)
