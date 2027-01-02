"""Promotions: admin CRUD for coupons/campaigns/banners/home sections + public home & collection endpoints."""

from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.audit import record_audit
from app.core.cached_response import cached_json
from app.core.crud import crud_router
from app.core.deps import DbSession, require_permissions
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.modules.catalog.caching import PRICED, invalidate_catalog_cache, seconds_until_schedule_change
from app.modules.catalog.models import Product
from app.modules.catalog.queries import card_options, to_cards
from app.modules.promotions.models import Banner, Campaign, CampaignProduct, Coupon, HomeSection
from app.modules.users.models import User

admin_router = APIRouter(prefix="/admin", tags=["admin-promotions"])
public_router = APIRouter(tags=["home"])


class CouponIn(BaseModel):
    code: str = Field(min_length=3, max_length=40)
    description: str | None = Field(None, max_length=255)
    type: Literal["percent", "fixed", "free_shipping"]
    value: Decimal = Field(0, ge=0, validate_default=True)
    min_order_amount: Decimal = Field(0, ge=0, validate_default=True)
    max_discount_amount: Decimal | None = Field(None, ge=0)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    usage_limit: int | None = Field(None, ge=1)
    per_customer_limit: int | None = Field(None, ge=1)
    first_order_only: bool = False
    scope: Literal["all", "categories", "products"] = "all"
    scope_ids: list[int] = Field(default_factory=list)
    affiliate_user_id: int | None = None
    is_active: bool = True


class CouponUpdate(BaseModel):
    description: str | None = Field(None, max_length=255)
    value: Decimal | None = Field(None, ge=0)
    min_order_amount: Decimal | None = Field(None, ge=0)
    max_discount_amount: Decimal | None = Field(None, ge=0)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    usage_limit: int | None = Field(None, ge=1)
    per_customer_limit: int | None = Field(None, ge=1)
    first_order_only: bool | None = None
    is_active: bool | None = None


class CouponOut(CouponIn):
    model_config = CouponIn.model_config | {"from_attributes": True}

    id: int


class BannerIn(BaseModel):
    placement: Literal["home_hero", "home_side", "category_top", "footer_strip"] = "home_hero"
    title: str | None = Field(None, max_length=120)
    image_desktop: str = Field(max_length=500)
    image_mobile: str | None = Field(None, max_length=500)
    link_url: str | None = Field(None, max_length=500)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    sort_order: int = 0
    is_active: bool = True


class BannerUpdate(BaseModel):
    title: str | None = Field(None, max_length=120)
    link_url: str | None = Field(None, max_length=500)
    sort_order: int | None = None
    is_active: bool | None = None


class BannerOut(BannerIn):
    model_config = BannerIn.model_config | {"from_attributes": True}

    id: int


class HomeSectionIn(BaseModel):
    type: Literal[
        "banner_slider", "category_tiles", "flash_deal", "product_grid", "product_carousel", "more_to_love"
    ]
    title_en: str | None = Field(None, max_length=120)
    title_bn: str | None = Field(None, max_length=120)
    config: dict[str, Any] = Field(default_factory=dict)
    platform: Literal["web", "app", "both"] = "both"
    sort_order: int = 0
    is_active: bool = True


class HomeSectionOut(HomeSectionIn):
    model_config = HomeSectionIn.model_config | {"from_attributes": True}

    id: int


class CampaignIn(BaseModel):
    slug: str = Field(min_length=3, max_length=120)
    name: str = Field(min_length=2, max_length=120)
    name_bn: str | None = Field(None, max_length=120)
    type: Literal["flash_deal", "collection"] = "flash_deal"
    banner_url: str | None = Field(None, max_length=500)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_active: bool = True
    product_ids: list[int] = Field(default_factory=list, max_length=200)


class CampaignUpdate(BaseModel):
    name: str | None = Field(None, max_length=120)
    name_bn: str | None = Field(None, max_length=120)
    banner_url: str | None = Field(None, max_length=500)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_active: bool | None = None
    product_ids: list[int] | None = Field(None, max_length=200)


class CampaignOut(CampaignIn):
    id: int


coupon_admin = crud_router(
    model=Coupon,
    create_schema=CouponIn,
    update_schema=CouponUpdate,
    out_schema=CouponOut,
    prefix="/admin/coupons",
    tag="admin-promotions",
    read_perm="marketing.read",
    write_perm="marketing.write",
    search_fields=("code",),
    order_by=Coupon.id.desc(),
    html_fields=(),
)
banner_admin = crud_router(
    model=Banner,
    create_schema=BannerIn,
    update_schema=BannerUpdate,
    out_schema=BannerOut,
    prefix="/admin/banners",
    tag="admin-promotions",
    read_perm="marketing.read",
    write_perm="marketing.write",
    search_fields=("title",),
    order_by=Banner.sort_order,
    html_fields=(),
    on_change=invalidate_catalog_cache,
)
section_admin = crud_router(
    model=HomeSection,
    create_schema=HomeSectionIn,
    update_schema=HomeSectionIn,
    out_schema=HomeSectionOut,
    prefix="/admin/home-sections",
    tag="admin-promotions",
    read_perm="marketing.read",
    write_perm="marketing.write",
    search_fields=("title_en",),
    order_by=HomeSection.sort_order,
    html_fields=(),
    on_change=invalidate_catalog_cache,
)


@admin_router.get("/campaigns", response_model=ApiResponse[list[CampaignOut]])
async def list_campaigns(
    db: DbSession,
    page: PageParams = Depends(),
    type: str | None = None,
    _: User = Depends(require_permissions("marketing.read")),
) -> dict:
    stmt = select(Campaign).order_by(Campaign.id.desc())
    if type:
        stmt = stmt.where(Campaign.type == type)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (await db.execute(stmt.offset(page.offset).limit(page.limit))).scalars().all()
    data = [
        CampaignOut(
            id=c.id,
            slug=c.slug,
            name=c.name,
            name_bn=c.name_bn,
            type=c.type,
            banner_url=c.banner_url,
            starts_at=c.starts_at,
            ends_at=c.ends_at,
            is_active=c.is_active,
            product_ids=[cp.product_id for cp in c.products],
        )
        for c in rows
    ]
    return paged(data, page, total)


@admin_router.post("/campaigns", response_model=ApiResponse[CampaignOut], status_code=201)
async def create_campaign(
    body: CampaignIn, db: DbSession, user: User = Depends(require_permissions("marketing.write"))
) -> dict:
    campaign = Campaign(
        slug=body.slug,
        name=body.name,
        name_bn=body.name_bn,
        type=body.type,
        banner_url=body.banner_url,
        starts_at=body.starts_at,
        ends_at=body.ends_at,
        is_active=body.is_active,
    )
    db.add(campaign)
    await db.flush()
    await _set_campaign_products(db, campaign, body.product_ids)
    record_audit(db, user.id, "create", "campaigns", campaign.id, after=body.model_dump(mode="json"))
    await db.commit()
    await invalidate_catalog_cache()
    return ok(
        CampaignOut(
            id=campaign.id,
            slug=campaign.slug,
            name=campaign.name,
            name_bn=campaign.name_bn,
            type=campaign.type,
            banner_url=campaign.banner_url,
            starts_at=campaign.starts_at,
            ends_at=campaign.ends_at,
            is_active=campaign.is_active,
            product_ids=body.product_ids,
        )
    )


@admin_router.patch("/campaigns/{campaign_id}", response_model=ApiResponse[CampaignOut])
async def update_campaign(
    campaign_id: int,
    body: CampaignUpdate,
    db: DbSession,
    user: User = Depends(require_permissions("marketing.write")),
) -> dict:
    campaign = (
        await db.execute(
            select(Campaign).options(selectinload(Campaign.products)).where(Campaign.id == campaign_id)
        )
    ).scalar_one_or_none()
    if campaign is None:
        from app.core.errors import NotFound

        raise NotFound("Campaign not found")
    for field in ("name", "banner_url", "starts_at", "ends_at", "is_active"):
        if getattr(body, field) is not None:
            setattr(campaign, field, getattr(body, field))
    if "name_bn" in body.model_fields_set:  # staff can take the Bangla name away again
        campaign.name_bn = body.name_bn
    if body.product_ids is not None:
        await _set_campaign_products(db, campaign, body.product_ids)
    after = body.model_dump(mode="json", exclude_unset=True)
    record_audit(db, user.id, "update", "campaigns", campaign_id, after=after)
    await db.commit()
    await invalidate_catalog_cache()
    links = (
        (await db.execute(select(CampaignProduct).where(CampaignProduct.campaign_id == campaign.id)))
        .scalars()
        .all()
    )
    return ok(
        CampaignOut(
            id=campaign.id,
            slug=campaign.slug,
            name=campaign.name,
            name_bn=campaign.name_bn,
            type=campaign.type,
            banner_url=campaign.banner_url,
            starts_at=campaign.starts_at,
            ends_at=campaign.ends_at,
            is_active=campaign.is_active,
            product_ids=[cp.product_id for cp in links],
        )
    )


async def _set_campaign_products(db: DbSession, campaign: Campaign, product_ids: list[int]) -> None:
    from sqlalchemy import delete

    await db.execute(delete(CampaignProduct).where(CampaignProduct.campaign_id == campaign.id))
    for pid in product_ids:
        db.add(CampaignProduct(campaign_id=campaign.id, product_id=pid))


@admin_router.post("/campaigns/{campaign_id}/products", response_model=ApiResponse[dict], status_code=201)
async def add_campaign_product(
    campaign_id: int,
    db: DbSession,
    product_id: int = Query(ge=1),
    discount_percent: Decimal | None = Query(None, ge=0, le=100),
    user: User = Depends(require_permissions("marketing.write")),
) -> dict:
    campaign = await db.get(Campaign, campaign_id)
    if campaign is None:
        from app.core.errors import NotFound

        raise NotFound("Campaign not found")
    campaign.products.append(CampaignProduct(product_id=product_id, discount_percent=discount_percent))
    after = {
        "product_id": product_id,
        "discount_percent": None if discount_percent is None else str(discount_percent),
    }
    record_audit(db, user.id, "add_product", "campaigns", campaign_id, after=after)
    await db.commit()
    await invalidate_catalog_cache()
    return ok({"campaign_id": campaign_id, "product_id": product_id})


def _now_filter(model) -> list[Any]:
    now = func.now()
    return [
        model.is_active.is_(True),
        model.starts_at.is_(None) | (model.starts_at <= now),
        model.ends_at.is_(None) | (model.ends_at >= now),
    ]


@public_router.get("/home", response_model=ApiResponse[dict])
async def home(request: Request, platform: Literal["web", "app"] = "web") -> Response:
    async def load(db: AsyncSession) -> dict:
        return ok(await _home(db, platform))

    return await cached_json(request, PRICED, ApiResponse[dict], load, platform,
                             expires_in=seconds_until_schedule_change)


async def _home(db: AsyncSession, platform: str) -> dict[str, Any]:
    sections = (
        (
            await db.execute(
                select(HomeSection)
                .where(HomeSection.is_active.is_(True), HomeSection.platform.in_((platform, "both")))
                .order_by(HomeSection.sort_order)
            )
        )
        .scalars()
        .all()
    )
    return {
        "banners": await _banners(db, "home_hero"),
        "side_banners": await _banners(db, "home_side"),
        "sections": [_section_payload(s) for s in sections],
    }


async def _banners(db: AsyncSession, placement: str) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            select(Banner)
            .where(*_now_filter(Banner), Banner.placement == placement)
            .order_by(Banner.sort_order)
        )
    ).scalars()
    return [BannerOut.model_validate(b, from_attributes=True).model_dump(mode="json") for b in rows]


def _section_payload(section: HomeSection) -> dict[str, Any]:
    return {
        "id": section.id,
        "type": section.type,
        "title_en": section.title_en,
        "title_bn": section.title_bn,
        "config": section.config,
        "sort_order": section.sort_order,
    }


@public_router.get("/collections/{slug}", response_model=ApiResponse[dict])
async def collection(slug: str, request: Request, page: PageParams = Depends()) -> Response:
    async def load(db: AsyncSession) -> dict:
        return await _collection(db, slug, page)

    return await cached_json(request, PRICED, ApiResponse[dict], load, page,
                             expires_in=seconds_until_schedule_change)


async def _collection(db: AsyncSession, slug: str, page: PageParams) -> dict[str, Any]:
    campaign = (
        await db.execute(select(Campaign).where(Campaign.slug == slug, Campaign.is_active.is_(True)))
    ).scalar_one_or_none()
    if campaign is None:
        from app.core.errors import NotFound

        raise NotFound("Collection not found")
    links = (
        (
            await db.execute(
                select(CampaignProduct)
                .where(CampaignProduct.campaign_id == campaign.id)
                .order_by(CampaignProduct.sort_order)
            )
        )
        .scalars()
        .all()
    )
    product_ids = [cp.product_id for cp in links]
    total = len(product_ids)
    page_ids = product_ids[page.offset : page.offset + page.limit]
    products = (
        list(
            (await db.execute(select(Product).options(*card_options()).where(Product.id.in_(page_ids))))
            .scalars()
            .all()
        )
        if page_ids
        else []
    )
    cards = await to_cards(db, products)  # already includes any running campaign discount
    return paged(
        {
            "slug": campaign.slug,
            "name": campaign.name,
            "name_bn": campaign.name_bn,
            "banner_url": campaign.banner_url,
            "ends_at": campaign.ends_at,
            "products": [c.model_dump(mode="json") for c in cards],
        },
        page,
        total,
    )


routers = (coupon_admin, banner_admin, section_admin, admin_router, public_router)
