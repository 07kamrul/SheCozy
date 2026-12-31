"""Idempotent seed: roles, locations+zones, attributes, size charts, demo catalog, settings, super admin.

Run:
    python -m app.seed             # full seed (including demo catalog)
    python -m app.seed --base-only # base data only (locations, roles, settings, super admin), and starter
                                   # pages, FAQs and home page if the shop has none
"""

import argparse
import asyncio
from decimal import Decimal
from typing import Any, TypedDict

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clear_old_logins import record_codes_required
from app.core.brand import DEFAULT_STORE, STORE_CONTACTS, STORE_KEY, STORE_WHATSAPP, WHATSAPP_KEY
from app.core.config import get_settings
from app.core.db import Base, SessionFactory, ensure_extensions
from app.core.security import hash_password, verify_password
from app.models_registry import *  # noqa: F401,F403 - register models
from app.modules.catalog.choices import ensure_attributes
from app.modules.catalog.models import (
    AttributeValue,
    Category,
    Product,
    ProductImage,
    ProductVariant,
    SizeChart,
)
from app.modules.content.models import BlogCategory, BlogPost, Faq, Page, Setting
from app.modules.content.starter import add_faqs, add_pages, add_posts, add_web_home
from app.modules.inventory.models import InventoryLevel, Warehouse
from app.modules.locations.models import OTHER_AREA, OTHER_AREA_BN, Area, District, Division, ShippingZone
from app.modules.notifications.models import NotificationTemplate
from app.modules.notifications.service import DEFAULT_INAPP, DEFAULT_SMS
from app.modules.promotions.models import HomeSection
from app.modules.staff.service import seed_roles
from app.modules.users.models import Permission, Role, User

# Admin that older versions created by default, with its login in the README. Kept only to find and retire it.
LEGACY_ADMIN_PHONE = "+8801700000000"
LEGACY_ADMIN_EMAIL = "admin@shecozy.com.bd"
LEGACY_ADMIN_PASSWORD = "ChangeMe!2026"


DIVISIONS: dict[str, list[str]] = {
    "Dhaka": [
        "Dhaka",
        "Gazipur",
        "Narayanganj",
        "Narsingdi",
        "Manikganj",
        "Munshiganj",
        "Tangail",
        "Kishoreganj",
        "Faridpur",
        "Gopalganj",
        "Madaripur",
        "Rajbari",
        "Shariatpur",
    ],
    "Chattogram": [
        "Chattogram",
        "Cox's Bazar",
        "Cumilla",
        "Feni",
        "Noakhali",
        "Rangamati",
        "Bandarban",
        "Khagrachhari",
        "Brahmanbaria",
        "Chandpur",
        "Lakshmipur",
    ],
    "Khulna": [
        "Khulna",
        "Jashore",
        "Satkhira",
        "Bagerhat",
        "Kushtia",
        "Chuadanga",
        "Meherpur",
        "Jhenaidah",
        "Magura",
        "Narail",
    ],
    "Rajshahi": [
        "Rajshahi",
        "Bogura",
        "Pabna",
        "Sirajganj",
        "Natore",
        "Naogaon",
        "Joypurhat",
        "Chapainawabganj",
    ],
    "Barishal": ["Barishal", "Patuakhali", "Bhola", "Pirojpur", "Barguna", "Jhalokati"],
    "Sylhet": ["Sylhet", "Moulvibazar", "Habiganj", "Sunamganj"],
    "Rangpur": [
        "Rangpur",
        "Dinajpur",
        "Kurigram",
        "Gaibandha",
        "Nilphamari",
        "Panchagarh",
        "Thakurgaon",
        "Lalmonirhat",
    ],
    "Mymensingh": ["Mymensingh", "Jamalpur", "Netrokona", "Sherpur"],
}

DHAKA_CITY = {"Dhaka": "inside_dhaka", "Gazipur": "inside_dhaka", "Narayanganj": "inside_dhaka"}
CITY_AREAS = {
    "Dhaka": ["Mirpur", "Dhanmondi", "Uttara", "Bashundhara", "Motijheel", "Old Dhaka"],
    "Gazipur": ["Tongi", "Sreepur"],
    "Narayanganj": ["Siddhirganj", "Fatullah"],
}

ATTRS = {
    "size": ["32", "34", "36", "38", "40", "Free Size"],
    "color": ["Black", "White", "Nude", "Pink", "Maroon", "Sky Blue"],
}

CATEGORIES: list[tuple[str, str, list[tuple[str, str]]]] = [
    (
        "Bras",
        "ব্রা",
        [
            ("Padded Bra", "প্যাডেড ব্রা"),
            ("Strapless Bra", "স্ট্র্যাপলেস ব্রা"),
            ("Push Up Bra", "পুশ আপ ব্রা"),
            ("Silicon Bra", "সিলিকন ব্রা"),
            ("Minimizer Bra", "মিনিমাইজার ব্রা"),
            ("Sports Bra", "স্পোর্টস ব্রা"),
            ("Nursing Bra", "নার্সিং ব্রা"),
            ("Cotton Bra", "কটন ব্রা"),
        ],
    ),
    ("Bra Panty Set", "ব্রা প্যান্টি সেট", []),
    ("Panty", "প্যান্টি", [("Cotton Panty", "কটন প্যান্টি"), ("Lace Panty", "লেস প্যান্টি")]),
    ("Tops", "টপস", []),
    ("Nightwear", "নাইটওয়্যার", [("Nighty", "নাইটি"), ("Two Piece Set", "টু পিস সেট")]),
    ("Intimate Outfit", "ইন্টিমেট আউটফিট", []),
    ("Shapewear", "শেপওয়্যার", []),
    ("Bikini Set", "বিকিনি সেট", []),
    ("Stocking", "স্টকিং", []),
    ("Body Suit", "বডি স্যুট", []),
    ("Accessories", "অ্যাক্সেসরিজ", []),
]

# Where the address isn't simply the name, so that links from before keep working.
CATEGORY_SLUGS = {"Bras": "all-type-bra"}

UNIFIED_SIZE_CHART_TABS = [
    {
        "title": "Bra Size",
        "columns": ["Under Bust / নিচের মাপ (ইঞ্চি)", "Over Bust / উপরের মাপ (ইঞ্চি)", "Cup / কাপ"],
        "rows": [
            ["32", '26" – 28"', '31" – 33"', "A / B"],
            ["34", '28" – 30"', '33" – 35"', "B / C"],
            ["36", '30" – 32"', '35" – 37"', "B / C"],
            ["38", '32" – 34"', '37" – 39"', "C / D"],
            ["40", '34" – 36"', '39" – 41"', "C / D"],
            ["42", '36" – 38"', '41" – 43"', "D"],
        ],
        "note": (
            "বিঃদ্রঃ সঠিক ফিটিংয়ের জন্য ফিতা দিয়ে বুকের নিচের মাপ (Under "
            "Bust) ও উপরের মাপ (Over Bust) মেপে সাইজ নির্বাচন করুন।"
        ),
    },
    {
        "title": "Panty Size",
        "columns": ["Waist / কোমর (ইঞ্চি)", "Hip / হিপ (ইঞ্চি)"],
        "rows": [
            ["S", '24" – 26"', '34" – 36"'],
            ["M", '26" – 28"', '36" – 38"'],
            ["L", '28" – 30"', '38" – 40"'],
            ["XL", '30" – 32"', '40" – 42"'],
            ["XXL", '32" – 35"', '42" – 45"'],
            ["Free Size", '26" – 34"', '34" – 42"'],
        ],
        "note": "বিঃদ্রঃ হাইজিন কারণে প্যান্টি রিটার্ন বা এক্সচেঞ্জযোগ্য নয়। দুই সাইজের মাঝামাঝি হলে বড় সাইজটি বেছে নিন।",
    },
    {
        "title": "Nighty Size",
        "columns": ["Bra Size Fit", "Chest / বডি (ইঞ্চি)", "Length / লম্বা (ইঞ্চি)"],
        "rows": [
            ["M", "34", '36" – 38"', '52" – 54"'],
            ["L", "36", '38" – 40"', '53" – 55"'],
            ["XL", "38", '40" – 42"', '54" – 56"'],
            ["XXL", "40 – 42", '42" – 44"', '55" – 56"'],
            ["Free Size (Stretchable)", "32 – 38 Fits", '32" – 40"', '52" – 55"'],
        ],
        "note": (
            "বিঃদ্রঃ Free Size Nighty গুলো স্ট্রেচেবল/অ্যাডজাস্টেবল হওয়ায় "
            "৩২ থেকে ৩৮ বডি সাইজ পর্যন্ত আরামদায়কভাবে ফিট হবে।"
        ),
    },
]

BLOG_CATEGORIES = [("life-style", "Life Style"), ("care-hygiene", "Care & Hygiene")]


class DemoProduct(TypedDict):
    slug: str
    name_en: str
    name_bn: str
    category: str
    price: str
    compare_at: str
    sizes: list[str]
    colors: list[str]


DEMO_PRODUCTS: list[DemoProduct] = [
    {
        "slug": "everyday-padded-bra",
        "name_en": "Everyday Comfort Padded Bra",
        "name_bn": "এভরিডে কমফোর্ট প্যাডেড ব্রা",
        "category": "Padded Bra",
        "price": "550",
        "compare_at": "750",
        "sizes": ["32", "34", "36"],
        "colors": ["Black", "Nude"],
    },
    {
        "slug": "push-up-bra-classic",
        "name_en": "Classic Push Up Bra",
        "name_bn": "ক্লাসিক পুশ আপ ব্রা",
        "category": "Push Up Bra",
        "price": "690",
        "compare_at": "950",
        "sizes": ["34", "36"],
        "colors": ["Black", "Pink"],
    },
    {
        "slug": "cotton-bra-panty-set",
        "name_en": "Cotton Bra & Panty Set",
        "name_bn": "কটন ব্রা প্যান্টি সেট",
        "category": "Bra Panty Set",
        "price": "890",
        "compare_at": "1150",
        "sizes": ["34", "36", "38"],
        "colors": ["Maroon", "Sky Blue"],
    },
    {
        "slug": "lace-nighty-free-size",
        "name_en": "Lace Detail Nighty - Free Size",
        "name_bn": "লেস নাইটি - ফ্রি সাইজ",
        "category": "Nighty",
        "price": "1250",
        "compare_at": "1600",
        "sizes": ["Free Size"],
        "colors": ["Maroon", "Black"],
    },
]

SETTINGS: dict[str, dict] = {
    "shipping": {"free_threshold": 3000, "cod_otp_threshold": 3000},
    "policies": {"return_days": 3, "panties_non_returnable": True, "discreet_packaging": True},
}

# Storefront/app runtime config read via GET /settings/public (admins fill the values later).
PUBLIC_SETTINGS: dict[str, Any] = {
    STORE_KEY: {**DEFAULT_STORE, **STORE_CONTACTS},
    WHATSAPP_KEY: STORE_WHATSAPP,
    "messenger_page_id": "",
    "ga4_measurement_id": "",
    "meta_pixel_id": "",
    "app_links": {"android": "", "ios": ""},
    "social_links": {"facebook": "", "instagram": "", "youtube": "", "tiktok": ""},
    "features": {"image_search": True, "compare": True, "messenger_chat": False},
    "social_login": {"google_client_id": "", "facebook_app_id": ""},
}

CATEGORY_GRID_LIMIT = 10
MORE_TO_LOVE_LIMIT = 12


async def _seed_locations(db: AsyncSession) -> None:
    """Zones and city areas for a new shop. An older shop only gets the districts and areas it lacks."""
    is_new = not (await db.execute(select(func.count()).select_from(Division))).scalar_one()
    if is_new:
        db.add_all(_default_zones())
    districts = await _add_missing_districts(db)
    zones = {z.code: z.id for z in (await db.execute(select(ShippingZone))).scalars()}
    if is_new:
        db.add_all(
            Area(district_id=districts[city], name_en=a, name_bn=a, shipping_zone_id=zones[DHAKA_CITY[city]])
            for city, areas in CITY_AREAS.items()
            for a in areas
        )
    await _add_missing_other_areas(db, districts, zones)


def _default_zones() -> list[ShippingZone]:
    return [
        ShippingZone(
            code=c,
            name=n,
            base_fee=Decimal(f),
            per_kg_extra=Decimal("20"),
            free_shipping_threshold=Decimal("3000"),
            est_days_min=dmin,
            est_days_max=dmax,
        )
        for c, n, f, dmin, dmax in [
            ("inside_dhaka", "Inside Dhaka", "70", 1, 2),
            ("suburban_dhaka", "Dhaka Suburbs", "100", 2, 3),
            ("outside_dhaka", "Outside Dhaka", "130", 2, 4),
        ]
    ]


async def _add_missing_districts(db: AsyncSession) -> dict[str, int]:
    """All districts by name, after adding those of DIVISIONS that are not there yet."""
    divisions = {d.name_en: d for d in (await db.execute(select(Division))).scalars()}
    added = {name: Division(name_en=name, name_bn=name) for name in DIVISIONS if name not in divisions}
    db.add_all(added.values())
    await db.flush()
    divisions |= added
    known = set((await db.execute(select(District.name_en))).scalars())
    db.add_all(
        District(division_id=divisions[division].id, name_en=name, name_bn=name)
        for division, names in DIVISIONS.items()
        for name in names
        if name not in known
    )
    await db.flush()
    return {d.name_en: d.id for d in (await db.execute(select(District))).scalars()}


async def _add_missing_other_areas(
    db: AsyncSession, districts: dict[str, int], zones: dict[str, int]
) -> None:
    """One more area per district, for everywhere that is not listed. Orders can't be placed without one."""
    have_one = set((await db.execute(select(Area.district_id).where(Area.name_en == OTHER_AREA))).scalars())
    for name, district_id in districts.items():
        zone = DHAKA_CITY.get(name, "outside_dhaka")
        if district_id in have_one:
            continue
        if zone not in zones:
            print(f"No delivery to all of {name}: the shipping zone '{zone}' is missing")
            continue
        db.add(
            Area(
                district_id=district_id,
                name_en=OTHER_AREA,
                name_bn=OTHER_AREA_BN,
                shipping_zone_id=zones[zone],
            )
        )
    await db.flush()


async def _seed_catalog(db: AsyncSession) -> None:
    """Demo categories, sizes, colours and products, for a shop that has no categories yet."""
    if (await db.execute(select(func.count()).select_from(Category))).scalar_one():
        return
    attrs = await ensure_attributes(db)
    for attr_code, values in ATTRS.items():
        for v in values:
            db.add(AttributeValue(attribute=attrs[attr_code], value=v, label_en=v))
    categories = await _add_demo_categories(db)
    chart = SizeChart(name="Size Guide / সাইজ চার্ট (Inch)", content={"tabs": UNIFIED_SIZE_CHART_TABS})
    warehouse = Warehouse(name="Main Warehouse", code="MAIN", is_default=True)
    db.add_all([chart, warehouse])
    await db.flush()

    all_values = (await db.execute(select(AttributeValue))).scalars().all()
    options = {(v.attribute.code, v.value): v for v in all_values}
    for spec in DEMO_PRODUCTS:
        product = _demo_product(spec, categories[spec["category"]], chart.id)
        db.add(product)
        await db.flush()
        await _add_demo_variants(db, product, spec, options, warehouse.id)


async def _add_demo_categories(db: AsyncSession) -> dict[str, Category]:
    """Add CATEGORIES, parents before their children. Returns them by English name."""
    categories: dict[str, Category] = {}
    for sort_order, (name, name_bn, _children) in enumerate(CATEGORIES):
        slug = CATEGORY_SLUGS.get(name, name.lower().replace("& ", "").replace(" ", "-"))
        categories[name] = Category(
            slug=slug, name_en=name, name_bn=name_bn, sort_order=sort_order, is_featured=True
        )
    db.add_all(categories.values())
    await db.flush()
    for name, _name_bn, children in CATEGORIES:
        for sort_order, (child_en, child_bn) in enumerate(children):
            categories[child_en] = Category(
                slug=child_en.lower().replace(" ", "-"),
                name_en=child_en,
                name_bn=child_bn,
                parent_id=categories[name].id,
                sort_order=sort_order,
                is_featured=True,
            )
            db.add(categories[child_en])
    return categories


def _demo_product(spec: DemoProduct, category: Category, size_chart_id: int) -> Product:
    text = f"{spec['name_en']} - comfortable, quality assured."
    product = Product(
        slug=spec["slug"],
        name_en=spec["name_en"],
        name_bn=spec["name_bn"],
        short_description=text,
        description_html=f"<p>{text}</p>",
        primary_category_id=category.id,
        size_chart_id=size_chart_id,
        status="active",
        tags=["new"],
    )
    product.categories = [category]
    product.images = [ProductImage(url=f"/media/seed/{spec['slug']}.webp", alt=spec["name_en"], sort_order=0)]
    return product


async def _add_demo_variants(
    db: AsyncSession,
    product: Product,
    spec: DemoProduct,
    options: dict[tuple[str, str], AttributeValue],
    warehouse_id: int,
) -> None:
    """Every size in every colour, with some stock."""
    for size in spec["sizes"]:
        for color in spec["colors"]:
            variant = ProductVariant(
                product=product,
                sku=f"SC-{product.id}-{size[:2].upper()}-{color[:3].upper()}",
                price=Decimal(spec["price"]),
                compare_at_price=Decimal(spec["compare_at"]),
            )
            variant.values = [options["size", size], options["color", color]]
            db.add(variant)
            await db.flush()
            db.add(InventoryLevel(variant_id=variant.id, warehouse_id=warehouse_id, on_hand=25, reserved=0))


async def _seed_misc(db: AsyncSession) -> None:
    existing_settings = {k for (k,) in (await db.execute(select(Setting.key)))}
    for key, value in SETTINGS.items():
        if key not in existing_settings:
            db.add(Setting(key=key, value=value))
    existing_templates = set((await db.execute(select(NotificationTemplate.code))).scalars())
    for code, body in DEFAULT_SMS.items():
        if code not in existing_templates:
            db.add(NotificationTemplate(code=code, channel="sms", body=body))
    for code, (subject, body) in DEFAULT_INAPP.items():
        if code not in existing_templates:
            db.add(NotificationTemplate(code=code, channel="email", subject=subject, body=body))
    existing_blog_cats = set((await db.execute(select(BlogCategory.slug))).scalars())
    for slug, name in BLOG_CATEGORIES:
        if slug not in existing_blog_cats:
            db.add(BlogCategory(slug=slug, name=name))
    await seed_super_admin(db)


async def seed_super_admin(db: AsyncSession) -> None:
    """Create the ADMIN_BOOTSTRAP_* super admin. Without those settings no admin is created.

    An account that already exists is left alone, so restarts never undo a password change and a customer
    who registered with the bootstrap email is never promoted to staff. The exception is a staff account that
    still has the published default password: it is blocked once a new admin replaces it.
    """
    settings = get_settings()
    email, password = settings.admin_bootstrap_email, settings.admin_bootstrap_password
    has_replacement = False
    if not (email and password):
        print("No super admin created: set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD to add one")
    elif password == LEGACY_ADMIN_PASSWORD:
        print("No super admin created: ADMIN_BOOTSTRAP_PASSWORD is the published default, choose another one")
    else:
        has_replacement = await _ensure_bootstrap_admin(db, email, password)
    await _retire_legacy_admin(db, has_replacement)


def _has_published_password(user: User) -> bool:
    return user.kind == "staff" and verify_password(LEGACY_ADMIN_PASSWORD, user.password_hash)


async def _ensure_bootstrap_admin(db: AsyncSession, email: str, password: str) -> bool:
    """Create the admin if missing; return whether a usable super admin now has this email."""
    existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if existing is not None and not _has_published_password(existing):
        is_usable = (
            existing.kind == "staff"
            and existing.status == "active"
            and any(r.name == "super_admin" for r in existing.roles)
        )
        if not is_usable:
            print(
                f"No super admin created: account {existing.id} has the ADMIN_BOOTSTRAP_EMAIL address "
                "but is not an active super admin. Choose another address."
            )
        return is_usable
    if existing is not None:
        # Blocked and replaced: a new password alone would leave sessions that are already open working.
        existing.status, existing.email, existing.phone = "blocked", None, None
        await db.flush()
        print(f"Replaced staff account {existing.id}: it still had the published default password")
    roles = (await db.execute(select(Role).options(selectinload(Role.permissions)))).scalars().all()
    db.add(
        User(
            full_name="Super Admin",
            email=email,
            password_hash=hash_password(password),
            kind="staff",
            status="active",
            roles=[r for r in roles if r.name == "super_admin"],
        )
    )
    await db.flush()
    return True


async def _retire_legacy_admin(db: AsyncSession, has_replacement: bool) -> None:
    """Block the old built-in admin if it still has its published password and another admin exists."""
    stmt = select(User).where(
        User.kind == "staff",
        User.status == "active",
        or_(User.phone == LEGACY_ADMIN_PHONE, User.email == LEGACY_ADMIN_EMAIL),
    )
    for legacy in (await db.execute(stmt)).scalars().all():
        if not _has_published_password(legacy):
            continue
        if not has_replacement:
            print(
                f"WARNING: staff account {legacy.id} still has the published default password. Change it, or "
                "set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD to replace that account."
            )
            continue
        legacy.status = "blocked"
        print(f"Blocked staff account {legacy.id}: it still had the published default password")
    await db.flush()


async def seed_public_settings(db: AsyncSession) -> None:
    """Add missing public settings; never overwrite values an admin already set."""
    existing = {k for (k,) in (await db.execute(select(Setting.key)))}
    for key, value in PUBLIC_SETTINGS.items():
        if key not in existing:
            db.add(Setting(key=key, value=value, is_public=True))
    await db.flush()


def default_home_sections(top_categories: list[Category]) -> list[tuple[str, str, dict[str, Any]]]:
    """Reference home order: tiles, featured, best sellers, one grid per top category, more to love, new."""
    category_grids = [
        ("product_grid", c.name_en, {"category": c.slug, "limit": CATEGORY_GRID_LIMIT})
        for c in top_categories
    ]
    return [
        ("category_tiles", "Top Categories", {}),
        ("product_carousel", "Featured", {"tag": "featured"}),
        ("product_carousel", "Best sellers", {"sort": "best_selling"}),
        *category_grids,
        ("more_to_love", "More to Love", {"sort": "best_selling", "limit": MORE_TO_LOVE_LIMIT}),
        ("product_carousel", "New arrivals", {"sort": "newest"}),
    ]


async def seed_home_sections(db: AsyncSession) -> None:
    """Create the default home layout once (skipped when any home section exists). Hero = banners."""
    if (await db.execute(select(func.count()).select_from(HomeSection))).scalar_one():
        return
    top_categories = list(
        (
            await db.execute(
                select(Category)
                .where(Category.parent_id.is_(None), Category.is_active.is_(True))
                .order_by(Category.sort_order, Category.id)
            )
        ).scalars()
    )
    for order, (kind, title, config) in enumerate(default_home_sections(top_categories)):
        db.add(HomeSection(type=kind, title_en=title, config=config, sort_order=order))
    await db.flush()


async def seed_starter_content(db: AsyncSession) -> None:
    """Give a new shop its own pages, FAQs, blog posts and home page. A shop that has any is left alone."""
    for model in (Page, Faq, BlogPost, HomeSection):
        if (await db.execute(select(func.count()).select_from(model))).scalar_one():
            return
    await seed_home_sections(db)
    await db.execute(update(HomeSection).values(platform="app"))  # the website has its own layout
    await add_web_home(db)
    await add_pages(db)
    await add_faqs(db)
    await add_posts(db)


async def seed_base_data(db: AsyncSession) -> None:
    """Idempotently seed what checkout, settings and admin need. No categories or products."""
    await _seed_locations(db)
    await ensure_attributes(db)  # without them the admin cannot give a product sizes or colours
    await seed_roles(db)  # idempotent: adds new permissions (e.g. notifications.send) to default roles
    await _seed_misc(db)
    await seed_public_settings(db)
    await record_codes_required(db)


async def main(base_only: bool = False) -> None:
    async with SessionFactory() as db:
        conn = await db.connection()
        await ensure_extensions(conn)
        await conn.run_sync(Base.metadata.create_all)
        await seed_base_data(db)
        if not base_only:
            await _seed_catalog(db)
        await seed_starter_content(db)
        if not base_only:
            await seed_home_sections(db)
        await db.commit()
        counts = {}
        for model in (
            User,
            Role,
            Permission,
            Division,
            District,
            Area,
            ShippingZone,
            Category,
            Product,
            ProductVariant,
            Setting,
        ):
            counts[model.__tablename__] = (
                await db.execute(select(func.count()).select_from(model))
            ).scalar_one()
        print("seeded:", counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed SheCozy database.")
    parser.add_argument(
        "--base-only",
        action="store_true",
        help="Seed only locations, roles, settings, templates, and super admin (no demo products).",
    )
    args = parser.parse_args()
    asyncio.run(main(base_only=args.base_only))
