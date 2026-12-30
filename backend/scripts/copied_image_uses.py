"""Finds everything on the website that still shows an image copied from another shop."""

from typing import Any

from sqlalchemy import ColumnElement, Select, Text, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.copied_content import COPIED_MEDIA_PREFIX
from app.modules.catalog.models import Brand, Category, Product, ProductImage
from app.modules.content.models import BlogPost, Faq, Page, Setting
from app.modules.promotions.models import Banner, Campaign, HomeSection


def holds_copied_image(*columns: Any) -> ColumnElement[bool]:
    return or_(*(cast(column, Text).contains(COPIED_MEDIA_PREFIX) for column in columns))


def _public_uses() -> dict[str, Select[Any]]:
    """What shoppers can see, and the name an admin knows it by."""
    photos = Product.images.any(holds_copied_image(ProductImage.url))
    return {
        "products on sale": select(Product.name_en).where(
            Product.status == "active",
            Product.deleted_at.is_(None),
            or_(photos, holds_copied_image(Product.description_html)),
        ),
        "categories": select(Category.name_en).where(
            Category.is_active, holds_copied_image(Category.image_url, Category.icon_url)
        ),
        "brands": select(Brand.name).where(Brand.is_active, holds_copied_image(Brand.logo_url)),
        "banners": select(func.coalesce(Banner.title, Banner.placement)).where(
            Banner.is_active, holds_copied_image(Banner.image_desktop, Banner.image_mobile)
        ),
        "campaigns": select(Campaign.name).where(
            Campaign.is_active, holds_copied_image(Campaign.banner_url)
        ),
        "homepage sections": select(func.coalesce(HomeSection.title_en, HomeSection.type)).where(
            HomeSection.is_active, holds_copied_image(HomeSection.config)
        ),
        "pages": select(Page.title_en).where(
            Page.is_active, holds_copied_image(Page.content_en, Page.content_bn)
        ),
        "questions": select(Faq.question_en).where(holds_copied_image(Faq.answer_en, Faq.answer_bn)),
        "blog posts": select(BlogPost.title).where(
            BlogPost.status == "published", holds_copied_image(BlogPost.cover_url, BlogPost.content_html)
        ),
        "settings": select(Setting.key).where(Setting.is_public, holds_copied_image(Setting.value)),
    }


async def public_uses(db: AsyncSession) -> dict[str, list[str]]:
    """The names of everything public with a copied image, by kind. Empty when there is nothing left."""
    found = {}
    for kind, query in _public_uses().items():
        names = sorted((await db.execute(query)).scalars())
        if names:
            found[kind] = names
    return found
