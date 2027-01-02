"""The home page the website starts with. Staff edit it in admin under Homepage sections."""

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.content.starter.adding import not_added_before
from app.modules.promotions.models import HomeSection

CAROUSEL_LIMIT = 12
WEB = "web"

# Each tile opens its category and is left out while that category is hidden. Add "image_url" to show a photo.
MOMENTS: list[dict[str, str]] = [
    {"title_en": "Everyday", "title_bn": "প্রতিদিন", "category": "cotton-bra", "icon": "sun"},
    {"title_en": "Sleep & lounge", "title_bn": "ঘুম ও আরাম", "category": "nightwear", "icon": "moon"},
    {"title_en": "Active", "title_bn": "ব্যায়াম ও চলাফেরা", "category": "sports-bra", "icon": "activity"},
    {
        "title_en": "Special occasions",
        "title_bn": "বিশেষ দিন",
        "category": "bra-panty-set",
        "icon": "sparkles",
    },
    {"title_en": "Maternity", "title_bn": "মাতৃত্ব", "category": "nursing-bra", "icon": "baby"},
]

# (type, English title, Bangla title, config). "sold" keeps products nobody has received out of Trending.
WEB_HOME: tuple[tuple[str, str, str, dict[str, Any]], ...] = (
    ("product_carousel", "New Arrivals", "নতুন এসেছে", {"sort": "newest", "limit": CAROUSEL_LIMIT}),
    ("category_tiles", "Shop by Moment", "উপলক্ষ অনুযায়ী কিনুন", {"tiles": MOMENTS}),
    (
        "product_carousel",
        "Trending",
        "এখন জনপ্রিয়",
        {"sort": "best_selling", "sold": True, "limit": CAROUSEL_LIMIT},
    ),
    ("category_tiles", "Shop by Style", "স্টাইল অনুযায়ী কিনুন", {}),
    ("product_carousel", "Featured", "বাছাই করা পণ্য", {"tag": "featured", "limit": CAROUSEL_LIMIT}),
    ("more_to_love", "More to Love", "আরও পছন্দের পণ্য", {"sort": "newest", "limit": CAROUSEL_LIMIT}),
)


async def add_web_home(db: AsyncSession) -> bool:
    """Add the website's home page, once ever. Returns whether it was added now."""
    if not await not_added_before(db, "starter_home", [WEB]):
        return False
    for order, (kind, title_en, title_bn, config) in enumerate(WEB_HOME):
        db.add(
            HomeSection(
                type=kind,
                title_en=title_en,
                title_bn=title_bn,
                config=config,
                platform=WEB,
                sort_order=order,
            )
        )
    await db.flush()
    return True
