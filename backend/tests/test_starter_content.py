"""What a new shop starts with: its own pages, FAQs, blog posts and home page."""

import re
import unicodedata
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Category
from app.modules.content.models import BlogPost, Faq, ImportedItem, Page
from app.modules.content.starter import FAQS, PAGES, POSTS, WEB_HOME, add_bangla_to_posts
from app.modules.promotions.models import HomeSection
from app.seed import _seed_catalog, seed_base_data, seed_starter_content
from scripts.refresh_content import clean_content

API = "/api/v1"
# Every starter text in English and in Bangla, by its name.
TEXTS = {
    **{page.slug: (page.content_en, page.content_bn) for page in PAGES},
    **{faq.question_en: (faq.answer_en, faq.answer_bn) for faq in FAQS},
    **{post.slug: (post.content_html, post.content_html_bn) for post in POSTS},
}
NAMES = [
    *((page.title_en, page.title_bn) for page in PAGES),
    *((faq.question_en, faq.question_bn) for faq in FAQS),
    *((text, bangla) for post in POSTS for text, bangla in (
        (post.title, post.title_bn), (post.excerpt, post.excerpt_bn),
    )),
]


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


def _latin_words(text: str) -> set[str]:
    """English words in a text. Tags are left out, and so are bra sizes, which are the same in Bangla."""
    words = re.findall(r"[0-9]*[A-Za-z]+", re.sub("<[^>]+>", " ", text))
    return {word for word in words if not re.fullmatch("[0-9]{2}[A-D]", word)}


@pytest.mark.parametrize("name", TEXTS)
def test_starter_texts_say_the_same_in_both_languages(name: str) -> None:
    english, bangla = TEXTS[name]

    assert _latin_words(bangla) == set()
    assert bangla == unicodedata.normalize("NFC", bangla)
    for part in ("<h2>", "<li>", "<ol>", "<ul>"):
        assert bangla.count(part) == english.count(part), part
    assert sorted(re.findall('href="([^"]+)"', bangla)) == sorted(re.findall('href="([^"]+)"', english))


def test_starter_titles_are_in_both_languages() -> None:
    assert [english for english, bangla in NAMES if not bangla or _latin_words(bangla)] == []


async def _posts(db: AsyncSession) -> dict[str, tuple[str | None, str | None, str | None]]:
    rows = await db.execute(
        select(BlogPost.slug, BlogPost.title_bn, BlogPost.excerpt_bn, BlogPost.content_html_bn)
    )
    return {slug: (title, excerpt, content) for slug, title, excerpt, content in rows}


@pytest.mark.parametrize("changed", ["title", "excerpt", "content_html"])
async def test_an_older_shop_gets_the_bangla_text_of_the_posts_it_did_not_change(
    db: AsyncSession, changed: str
) -> None:
    await seed_base_data(db)
    await seed_starter_content(db)
    full = await _posts(db)
    fit, care, outfits = (post.slug for post in POSTS)
    nothing = {"title_bn": None, "excerpt_bn": None, "content_html_bn": None}
    await db.execute(update(BlogPost).values(**nothing))
    await db.execute(delete(ImportedItem).where(ImportedItem.kind == "starter_post_bn"))
    for slug, own in {
        care: {changed: "My own care tips."},
        outfits: {"title_bn": "নিজের শিরোনাম"},
    }.items():
        await db.execute(update(BlogPost).where(BlogPost.slug == slug).values(**own))

    await add_bangla_to_posts(db)
    await add_bangla_to_posts(db)

    assert all(full[fit]), "a new shop has them from the start"
    assert await _posts(db) == {
        fit: full[fit],
        care: (None, None, None),
        outfits: ("নিজের শিরোনাম", None, None),
    }


async def test_bangla_texts_of_posts_that_staff_cleared_stay_cleared(db: AsyncSession) -> None:
    await seed_base_data(db)
    await seed_starter_content(db)
    await add_bangla_to_posts(db)
    await db.execute(update(BlogPost).values(title_bn=None, excerpt_bn=None, content_html_bn=None))

    await add_bangla_to_posts(db)

    assert set((await _posts(db)).values()) == {(None, None, None)}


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
