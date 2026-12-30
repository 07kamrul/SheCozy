"""What a new shop starts with: its own pages, FAQs, blog posts and home page."""

from pathlib import Path

from httpx import AsyncClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Category
from app.modules.content.models import BlogPost, Faq, Page
from app.modules.content.starter import FAQS, PAGES, POSTS, WEB_HOME
from app.modules.promotions.models import HomeSection
from app.seed import _seed_catalog, seed_base_data, seed_starter_content
from scripts.refresh_content import clean_content

API = "/api/v1"


async def _titles(client: AsyncClient, platform: str) -> list[str]:
    home = (await client.get(f"{API}/home", params={"platform": platform})).json()["data"]
    return [section["title_en"] for section in home["sections"]]


async def test_a_new_shop_starts_with_its_own_pages_faqs_posts_and_home_page(
    client: AsyncClient, db: AsyncSession
) -> None:
    await seed_base_data(db)
    await seed_starter_content(db)
    await db.commit()

    pages = {slug: (await client.get(f"{API}/pages/{slug}")).status_code for slug in (p.slug for p in PAGES)}
    assert set(pages.values()) == {200}
    groups = (await client.get(f"{API}/faqs")).json()["data"]
    assert sum(len(group["items"]) for group in groups) == len(FAQS)
    posts = (await client.get(f"{API}/blog/posts")).json()["data"]
    assert {p["title"] for p in posts} == {p.title for p in POSTS}
    assert await _titles(client, "web") == [title for _, title, _, _ in WEB_HOME]
    assert "Top Categories" in await _titles(client, "app"), "the mobile app keeps its own layout"


async def test_a_shop_that_already_has_a_page_is_left_alone(db: AsyncSession) -> None:
    db.add(Page(slug="about-us", title_en="My story", content_en="<p>Mine.</p>"))
    await db.flush()

    await seed_starter_content(db)

    assert (await db.execute(select(Page.title_en))).scalars().all() == ["My story"]
    for model in (Faq, BlogPost, HomeSection):
        assert (await db.execute(select(func.count()).select_from(model))).scalar_one() == 0


async def test_a_restart_does_not_bring_back_what_staff_deleted(db: AsyncSession) -> None:
    await seed_base_data(db)
    await seed_starter_content(db)
    for model in (Page, Faq, BlogPost, HomeSection):
        await db.execute(delete(model))

    await seed_starter_content(db)

    for model in (Page, Faq, BlogPost):
        assert (await db.execute(select(func.count()).select_from(model))).scalar_one() == 0


async def test_bras_keep_the_address_that_links_already_use(db: AsyncSession) -> None:
    await _seed_catalog(db)

    rows = (await db.execute(select(Category.slug, Category.name_en, Category.name_bn))).all()

    assert ("all-type-bra", "Bras", "ব্রা") in [tuple(row) for row in rows]
    assert "All Type Bra" not in {row.name_en for row in rows}


async def test_the_clean_up_does_not_add_the_home_page_a_second_time(
    db: AsyncSession, tmp_path: Path
) -> None:
    await seed_base_data(db)
    await seed_starter_content(db)
    await db.commit()
    for name in ("products", "brands", "pages", "faqs", "blogs"):
        (tmp_path / f"{name}.json").write_text("[]", encoding="utf-8")

    await clean_content(db, tmp_path)

    web = select(func.count()).select_from(HomeSection).where(HomeSection.platform == "web")
    assert (await db.execute(web)).scalar_one() == len(WEB_HOME)
