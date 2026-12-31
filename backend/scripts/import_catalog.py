"""Categories and brands of a scrape."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.modules.catalog.models import Brand, Category, SizeChart
from scripts.import_run import ImportRun, ItemKey, slugify


async def import_categories(
    run: ImportRun, size_chart: SizeChart
) -> tuple[dict[str, Category], set[ItemKey]]:
    """Returns every category of the shop by its slug, and the categories of this scrape."""
    by_slug = {c.slug: c for c in (await run.db.execute(select(Category))).scalars()}
    items: set[ItemKey] = set()
    parents_first = sorted(run.load("categories"), key=lambda spec: bool(spec.get("parent_slug")))
    for sort_order, spec in enumerate(parents_first):
        slug = spec["slug"][:120]
        items.add(("category", slug))
        if ("category", slug) in run.known:
            continue
        parent = by_slug.get(spec.get("parent_slug") or "")
        if slug in by_slug:
            _complete_category(by_slug[slug], spec, parent, run.publish)
            continue
        category = Category(
            slug=slug,
            name_en=_category_name(spec),
            name_bn=_bengali_name(spec),
            parent_id=parent.id if parent else None,
            image_url=spec.get("image_url") if run.publish else None,
            sort_order=sort_order,
            is_active=True,
            is_featured=True,
            size_chart_id=size_chart.id,
        )
        run.db.add(category)
        await run.db.flush()
        by_slug[slug] = category
    return by_slug, items


def _complete_category(
    category: Category, spec: dict[str, Any], parent: Category | None, publish: bool
) -> None:
    """Fill in what is empty. Nothing that staff typed in is replaced."""
    if publish and spec.get("image_url") and not category.image_url:
        category.image_url = spec["image_url"]
    if _bengali_name(spec) and not category.name_bn:
        category.name_bn = _bengali_name(spec)
    if parent and category.parent_id is None:
        category.parent_id = parent.id


def _category_name(spec: dict[str, Any]) -> str:
    """The scraper sometimes picked up the link text "See More" instead of the category's name."""
    name = spec["name_en"].strip()
    return (spec["slug"].replace("-", " ").title() if name.lower() == "see more" else name)[:120]


def _bengali_name(spec: dict[str, Any]) -> str | None:
    return (spec.get("name_bn") or "")[:120] or None


async def import_brands(run: ImportRun) -> tuple[dict[str, Brand], set[ItemKey]]:
    """Returns every brand of the shop by its slug, and the brands of this scrape."""
    by_slug = {b.slug: b for b in (await run.db.execute(select(Brand))).scalars()}
    items: set[ItemKey] = set()
    for row in run.load("brands"):
        spec = row if isinstance(row, dict) else {"name": str(row)}
        name, logo_url = spec["name"], spec.get("logo_url")
        slug = (spec.get("slug") or slugify(name))[:120]
        items.add(("brand", slug))
        if ("brand", slug) in run.known:
            continue
        brand = by_slug.get(slug)
        if brand is None:
            brand = Brand(
                slug=slug,
                name=name[:120],
                logo_url=logo_url if run.publish else None,
                is_active=run.publish,
            )
            run.db.add(brand)
            await run.db.flush()
            by_slug[slug] = brand
        elif run.publish and logo_url and not brand.logo_url:
            brand.logo_url = logo_url
    return by_slug, items
