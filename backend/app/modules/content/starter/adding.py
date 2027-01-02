"""Adds the starter texts to a shop. Each one is added once ever, so deleting one in admin is final."""

from collections.abc import Iterable, Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.text import sanitize_html
from app.modules.content.models import BlogCategory, BlogPost, Faq, ImportedItem, Page
from app.modules.content.starter.faqs import FAQS
from app.modules.content.starter.pages import PAGES
from app.modules.content.starter.posts import LOCALE, POSTS
from app.modules.content.starter.shapes import StarterFaq, StarterPage, StarterPost


async def not_added_before(db: AsyncSession, kind: str, keys: Iterable[str]) -> frozenset[str]:
    """The keys never seen under this kind, which are remembered from now on."""
    wanted = set(keys)
    seen = select(ImportedItem.key).where(ImportedItem.kind == kind, ImportedItem.key.in_(wanted))
    new = wanted - set((await db.execute(seen)).scalars())
    if new:
        rows = [{"kind": kind, "key": key} for key in sorted(new)]
        await db.execute(pg_insert(ImportedItem).values(rows).on_conflict_do_nothing())
    return frozenset(new)


def page_values(page: StarterPage) -> dict[str, Any]:
    return {
        "title_en": page.title_en,
        "title_bn": page.title_bn,
        "seo_description": page.seo_description,
        "content_en": sanitize_html(page.content_en.strip()),
        "content_bn": sanitize_html(page.content_bn.strip()),
        "is_active": True,
    }


async def add_pages(db: AsyncSession) -> Sequence[str]:
    new = await not_added_before(db, "starter_page", (p.slug for p in PAGES))
    taken = set((await db.execute(select(Page.slug))).scalars())
    added = [p for p in PAGES if p.slug in new - taken]
    db.add_all(Page(slug=p.slug, **page_values(p)) for p in added)
    await db.flush()
    return [p.slug for p in added]


def _faq_values(faq: StarterFaq, order: int) -> dict[str, Any]:
    return {
        "group": faq.group,
        "question_en": faq.question_en,
        "answer_en": sanitize_html(faq.answer_en) or "",
        "question_bn": faq.question_bn,
        "answer_bn": sanitize_html(faq.answer_bn),
        "sort_order": order,
    }


async def add_faqs(db: AsyncSession, rewrite: Sequence[Faq] = ()) -> Sequence[str]:
    """Add the starter questions. The rows in `rewrite` are used first, so their old text is overwritten."""
    new = await not_added_before(db, "starter_faq", (f.question_en for f in FAQS))
    others = select(func.lower(Faq.question_en)).where(Faq.id.not_in([row.id for row in rewrite]))
    asked = set((await db.execute(others)).scalars())
    added = [
        _faq_values(f, order)
        for order, f in enumerate(FAQS)
        if f.question_en in new and f.question_en.lower() not in asked
    ]
    for row, values in zip(rewrite, added, strict=False):
        for field, value in values.items():
            setattr(row, field, value)
    db.add_all(Faq(**values) for values in added[len(rewrite) :])
    await db.flush()
    return [values["question_en"] for values in added]


def _bangla_of(post: StarterPost) -> dict[str, str | None]:
    return {
        "title_bn": post.title_bn,
        "excerpt_bn": post.excerpt_bn,
        "content_html_bn": sanitize_html(post.content_html_bn.strip()),
    }


async def add_bangla_to_posts(db: AsyncSession) -> None:
    """Starter posts of older shops are in English only. Those that staff rewrote or translated stay so.

    Each post gets its Bangla once ever, so clearing it in admin is final.
    """
    new = await not_added_before(db, "starter_post_bn", (p.slug for p in POSTS))
    bangla = (BlogPost.title_bn, BlogPost.excerpt_bn, BlogPost.content_html_bn)
    for post in (p for p in POSTS if p.slug in new):
        untouched = (
            BlogPost.slug == post.slug,
            BlogPost.title == post.title,
            BlogPost.excerpt == post.excerpt,
            BlogPost.content_html == sanitize_html(post.content_html.strip()),
            *(column.is_(None) for column in bangla),
        )
        await db.execute(update(BlogPost).where(*untouched).values(**_bangla_of(post)))


async def add_posts(db: AsyncSession) -> Sequence[str]:
    new = await not_added_before(db, "starter_post", (p.slug for p in POSTS))
    taken = set((await db.execute(select(BlogPost.slug))).scalars())
    topics = {slug: id_ for id_, slug in await db.execute(select(BlogCategory.id, BlogCategory.slug))}
    added = [p for p in POSTS if p.slug in new - taken]
    db.add_all(
        BlogPost(
            slug=p.slug,
            title=p.title,
            excerpt=p.excerpt,
            content_html=sanitize_html(p.content_html.strip()) or "",
            **_bangla_of(p),
            category_id=topics.get(p.category_slug),
            locale=LOCALE,
            status="published",
            seo_description=p.excerpt,
            published_at=datetime.now(UTC),
        )
        for p in added
    )
    await db.flush()
    return [p.title for p in added]
