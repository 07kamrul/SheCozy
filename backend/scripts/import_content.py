"""Banners, blog posts, pages and FAQs of a scrape."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.modules.content.models import BlogCategory, BlogPost, Faq, Page
from app.modules.promotions.models import Banner
from scripts.import_run import ImportRun, ItemKey, slugify


async def import_content(run: ImportRun) -> tuple[dict[str, int], set[ItemKey]]:
    """Returns the counts for the summary, and all banners, posts, pages and FAQs of this scrape."""
    banners, banner_items = await _import_banners(run)
    blogs, blog_items = await _import_blogs(run)
    pages, page_items = await _import_pages(run)
    faqs, faq_items = await _import_faqs(run)
    counts = {
        "banners_added": banners,
        "blogs_upserted": blogs,  # also those that were left as they are
        "pages_upserted": pages,  # also those that were left as they are
        "faqs_upserted": faqs,
    }
    return counts, {*banner_items, *blog_items, *page_items, *faq_items}


async def _import_banners(run: ImportRun) -> tuple[int, set[ItemKey]]:
    existing = set((await run.db.execute(select(Banner.image_desktop))).scalars())
    items: set[ItemKey] = set()
    added = 0
    for spec in run.load("banners"):
        image = spec.get("image_url")
        if not image:
            continue
        items.add(("banner", image[:500]))
        if image in existing or ("banner", image[:500]) in run.known:
            continue
        run.db.add(_new_banner(spec, image, added, run.publish))
        existing.add(image)
        added += 1
    return added, items


def _new_banner(spec: dict[str, Any], image: str, position: int, publish: bool) -> Banner:
    link_url = spec.get("link_url") or "/shop"
    return Banner(
        placement="home_hero",
        title=(spec.get("title") or "")[:120] or None,
        image_desktop=image[:500],
        image_mobile=(spec.get("image_mobile") or image)[:500],
        link_url="/shop" if link_url == "#" else link_url[:500],
        sort_order=spec.get("sort_order", position),
        is_active=publish,
    )


async def _import_blogs(run: ImportRun) -> tuple[int, set[ItemKey]]:
    categories = {c.slug: c for c in (await run.db.execute(select(BlogCategory))).scalars()}
    items: set[ItemKey] = set()
    count = 0
    for spec in run.load("blogs"):
        slug = spec["slug"][:200]
        items.add(("blog", slug))
        if ("blog", slug) in run.known:
            continue
        category_name = spec.get("category") or "Care & Hygiene"
        category_slug = slugify(category_name)[:120]
        if category_slug not in categories:
            category = BlogCategory(slug=category_slug, name=category_name[:120])
            run.db.add(category)
            await run.db.flush()
            categories[category_slug] = category
        await _save_post(run, spec, slug, categories[category_slug].id)
        count += 1
    return count, items


async def _save_post(run: ImportRun, spec: dict[str, Any], slug: str, category_id: int) -> None:
    post = (await run.db.execute(select(BlogPost).where(BlogPost.slug == slug))).scalar_one_or_none()
    if post is None:
        post = BlogPost(
            slug=slug,
            title=spec["title"][:200],
            excerpt=(spec.get("excerpt") or "")[:500] or None,
            content_html=spec.get("content_html") or "",
            cover_url=spec.get("cover_url"),
            category_id=category_id,
            status="published" if run.publish else "draft",
            published_at=run.started_at if run.publish else None,
        )
        run.db.add(post)
    elif run.update_existing and (run.publish or post.status != "published"):
        post.title = spec["title"][:200]
        post.category_id = category_id
        post.excerpt = (spec.get("excerpt") or "")[:500] or post.excerpt
        post.content_html = spec.get("content_html") or post.content_html
        post.cover_url = spec.get("cover_url") or post.cover_url


async def _import_pages(run: ImportRun) -> tuple[int, set[ItemKey]]:
    items: set[ItemKey] = set()
    count = 0
    for spec in run.load("pages"):
        slug = spec["slug"][:120]
        items.add(("page", slug))
        if ("page", slug) in run.known:
            continue
        page = (await run.db.execute(select(Page).where(Page.slug == slug))).scalar_one_or_none()
        if page is None:
            page = Page(
                slug=slug,
                title_en=spec["title_en"][:200],
                title_bn=spec.get("title_bn"),
                content_en=spec.get("content_en") or "",
                is_active=run.publish,
            )
            run.db.add(page)
        elif run.update_existing and spec.get("content_en") and (run.publish or not page.is_active):
            page.content_en = spec["content_en"]
        count += 1
    return count, items


async def _import_faqs(run: ImportRun) -> tuple[int, set[ItemKey]]:
    if not run.publish:  # an FAQ cannot be unpublished
        return 0, set()
    existing = {f.question_en.strip().lower(): f for f in (await run.db.execute(select(Faq))).scalars()}
    items: set[ItemKey] = set()
    count = 0
    for position, spec in enumerate(run.load("faqs")):
        question = (spec.get("question_en") or "").strip()[:300]
        answer = (spec.get("answer_en") or "").strip()
        if not question or not answer:
            continue
        key = question.lower()
        items.add(("faq", key))
        if ("faq", key) in run.known or (key in existing and not run.update_existing):
            continue
        sort_order = spec.get("sort_order", position)
        if key in existing:
            existing[key].answer_en = answer
            existing[key].sort_order = sort_order
        else:
            existing[key] = _new_faq(spec, question, answer, sort_order)
            run.db.add(existing[key])
        count += 1
    return count, items


def _new_faq(spec: dict[str, Any], question: str, answer: str, sort_order: int) -> Faq:
    return Faq(
        group=(spec.get("group") or "General")[:60],
        question_en=question,
        answer_en=answer,
        question_bn=(spec.get("question_bn") or "")[:300] or None,
        answer_bn=spec.get("answer_bn") or None,
        sort_order=sort_order,
    )
