"""Idempotent seed: roles, locations+zones, attributes, size charts, demo catalog, settings, super admin.

Run: ~/.shecozy/venv/bin/python -m app.seed   (respects SC_ENV / SC_DATABASE_URL)
"""

import asyncio
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.db import Base, SessionFactory, ensure_extensions
from app.core.security import hash_password
from app.models_registry import *  # noqa: F401,F403 - register models
from app.modules.catalog.models import (
    Attribute,
    AttributeValue,
    Category,
    Product,
    ProductImage,
    ProductVariant,
    SizeChart,
)
from app.modules.content.models import Setting
from app.modules.inventory.models import InventoryLevel, Warehouse
from app.modules.locations.models import Area, District, Division, ShippingZone
from app.modules.notifications.models import NotificationTemplate
from app.modules.notifications.service import DEFAULT_INAPP, DEFAULT_SMS
from app.modules.promotions.models import HomeSection
from app.modules.staff.service import seed_roles
from app.modules.users.models import Permission, Role, User

SUPER_ADMIN_PHONE = "+8801700000000"
SUPER_ADMIN_PASSWORD = "ChangeMe!2026"  # must be reset after first login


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
    ],
    "Khulna": ["Khulna", "Jashore", "Satkhira", "Bagerhat", "Kushtia", "Chuadanga", "Meherpur", "Jhenaidah"],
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

ATTRS = {
    "size": ["32", "34", "36", "38", "40", "Free Size"],
    "color": ["Black", "White", "Nude", "Pink", "Maroon", "Sky Blue"],
}

CATEGORIES = [
    (
        "Bras",
        None,
        [
            "Padded Bra",
            "Strapless Bra",
            "Push Up Bra",
            "Sports Bra",
            "Nursing Bra",
            "Minimizer Bra",
            "Silicon Bra",
            "Cotton Bra",
        ],
    ),
    ("Bra Panty Set", None, []),
    ("Panty", None, ["Cotton Panty", "Lace Panty"]),
    ("Tops & Tunics", None, []),
    ("Nightwear", None, ["Nighty", "Two Piece Set"]),
    ("Shape Wear", None, []),
    ("Accessories", None, []),
]

SIZE_CHART = {
    "bra": {
        "32": {"underbust": "26-28", "bust": "29-31"},
        "34": {"underbust": "28-30", "bust": "31-33"},
        "36": {"underbust": "30-32", "bust": "33-35"},
        "38": {"underbust": "32-34", "bust": "35-37"},
    },
    "panty": {
        "S": {"waist": "24-26", "hip": "34-36"},
        "M": {"waist": "26-28", "hip": "36-38"},
        "L": {"waist": "28-30", "hip": "38-40"},
    },
    "nighty": {"Free Size": {"bust": "up to 40", "length": "52 inches"}},
}

DEMO_PRODUCTS = [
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
    "store": {
        "name_en": "SheCozy",
        "name_bn": "শিকোজি",
        "phone": "+8801700000000",
        "email": "care@shecozy.com.bd",
    },
    "shipping": {"free_threshold": 3000, "cod_otp_threshold": 3000},
    "policies": {"return_days": 3, "panties_non_returnable": True, "discreet_packaging": True},
}

# Storefront/app runtime config read via GET /settings/public (admins fill the values later).
PUBLIC_SETTINGS: dict[str, Any] = {
    "whatsapp_number": "",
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
    if (await db.execute(select(func.count()).select_from(Division))).scalar_one():
        return
    zones = {
        c: ShippingZone(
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
    }
    db.add_all(zones.values())
    area_zone_for_district: dict[str, str] = {}
    for div_name, districts in DIVISIONS.items():
        div = Division(name_en=div_name, name_bn=div_name)
        db.add(div)
        for d_name in districts:
            area_zone_for_district[d_name] = DHAKA_CITY.get(d_name, "outside_dhaka")
    await db.flush()
    divisions = {d.name_en: d.id for d in (await db.execute(select(Division))).scalars()}
    for div_name, districts in DIVISIONS.items():
        for d_name in districts:
            db.add(District(division_id=divisions[div_name], name_en=d_name, name_bn=d_name))
    await db.flush()
    districts = {d.name_en: d.id for d in (await db.execute(select(District))).scalars()}
    for city, areas in {
        "Dhaka": ["Mirpur", "Dhanmondi", "Uttara", "Bashundhara", "Motijheel", "Old Dhaka"],
        "Gazipur": ["Tongi", "Sreepur"],
        "Narayanganj": ["Siddhirganj", "Fatullah"],
    }.items():
        for a in areas:
            db.add(
                Area(
                    district_id=districts[city],
                    name_en=a,
                    name_bn=a,
                    shipping_zone_id=zones[area_zone_for_district[city]].id,
                )
            )


async def _seed_catalog(db: AsyncSession) -> None:
    if (await db.execute(select(func.count()).select_from(Category))).scalar_one():
        return
    attrs: dict[str, Attribute] = {}
    for attr_code, values in ATTRS.items():
        attr = Attribute(code=attr_code, name_en=attr_code.capitalize())
        db.add(attr)
        attrs[attr_code] = attr
        for v in values:
            db.add(AttributeValue(attribute=attr, value=v, label_en=v))
    cats: dict[str, Category] = {}
    for name, _desc, _children in CATEGORIES:
        parent = Category(slug=name.lower().replace("& ", "").replace(" ", "-"), name_en=name)
        db.add(parent)
        cats[name] = parent
    await db.flush()
    for name, _desc, children in CATEGORIES:
        for child in children:
            c = Category(slug=child.lower().replace(" ", "-"), name_en=child, parent_id=cats[name].id)
            db.add(c)
            cats[child] = c

    def _chart(name: str, rows: dict[str, dict[str, str]]) -> SizeChart:
        cols = list(next(iter(rows.values())).keys())
        return SizeChart(
            name=name,
            content={
                "tabs": [
                    {"title": name, "columns": cols, "rows": [[k, *r.values()] for k, r in rows.items()]}
                ]
            },
        )

    bra_chart = _chart("Bra Size Chart", SIZE_CHART["bra"])
    db.add(bra_chart)
    db.add(_chart("Panty Size Chart", SIZE_CHART["panty"]))
    db.add(_chart("Nighty Size Chart", SIZE_CHART["nighty"]))
    wh = Warehouse(name="Main Warehouse", code="MAIN", is_default=True)
    db.add(wh)
    await db.flush()
    all_values = (await db.execute(select(AttributeValue))).scalars().all()
    sizes = {v.value: v for v in all_values if v.attribute.code == "size"}
    colors = {v.value: v for v in all_values if v.attribute.code == "color"}
    for spec in DEMO_PRODUCTS:
        product = Product(
            slug=spec["slug"],
            name_en=spec["name_en"],
            name_bn=spec["name_bn"],
            short_description=f"{spec['name_en']} - comfortable, quality assured.",
            description_html=f"<p>{spec['name_en']} - comfortable, quality assured.</p>",
            primary_category_id=cats[spec["category"]].id,
            size_chart_id=bra_chart.id,
            status="active",
            tags=["new"],
        )
        product.categories = [cats[spec["category"]]]
        product.images = [
            ProductImage(url=f"/media/seed/{spec['slug']}.webp", alt=spec["name_en"], sort_order=0)
        ]
        db.add(product)
        await db.flush()
        for size in spec["sizes"]:
            for color in spec["colors"]:
                sku = f"SC-{product.id}-{size[:2].upper()}-{color[:3].upper()}"
                variant = ProductVariant(
                    product=product,
                    sku=sku,
                    price=Decimal(spec["price"]),
                    compare_at_price=Decimal(spec["compare_at"]),
                )
                variant.values = [sizes[size], colors[color]]
                db.add(variant)
                await db.flush()
                db.add(InventoryLevel(variant_id=variant.id, warehouse_id=wh.id, on_hand=25, reserved=0))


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
    admin = (await db.execute(select(User).where(User.phone == SUPER_ADMIN_PHONE))).scalar_one_or_none()
    if admin is None:
        admin = User(
            full_name="Super Admin",
            phone=SUPER_ADMIN_PHONE,
            email="admin@shecozy.com.bd",
            password_hash=hash_password(SUPER_ADMIN_PASSWORD),
            kind="staff",
            status="active",
        )
        db.add(admin)
        roles = (await db.execute(select(Role).options(selectinload(Role.permissions)))).scalars().all()
        admin.roles = [r for r in roles if r.name == "super_admin"]
    await db.flush()


async def seed_public_settings(db: AsyncSession) -> None:
    """Add missing public settings; never overwrite values an admin already set."""
    existing = {k for (k,) in (await db.execute(select(Setting.key)))}
    for key, value in PUBLIC_SETTINGS.items():
        if key not in existing:
            db.add(Setting(key=key, value=value, is_public=True))
    await db.flush()


def _home_section_specs(top_categories: list[Category]) -> list[tuple[str, str, dict[str, Any]]]:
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
    for order, (kind, title, config) in enumerate(_home_section_specs(top_categories)):
        db.add(HomeSection(type=kind, title_en=title, config=config, sort_order=order))
    await db.flush()


async def main() -> None:
    async with SessionFactory() as db:
        conn = await db.connection()
        await ensure_extensions(conn)
        await conn.run_sync(Base.metadata.create_all)
        await _seed_locations(db)
        await seed_roles(db)  # idempotent: adds new permissions (e.g. notifications.send) to default roles
        await _seed_catalog(db)
        await _seed_misc(db)
        await seed_public_settings(db)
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
    asyncio.run(main())
