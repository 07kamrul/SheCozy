"""Text part of scripts.refresh_store: pages, FAQs, blog, home page, contact details and SMS texts.

Replaced and removed texts are kept in the audit log, where an admin can read and copy them.
"""

from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.brand import STORE_CONTACTS, STORE_KEY, STORE_NAME, STORE_WHATSAPP, WHATSAPP_KEY
from app.modules.catalog.copied_content import is_copied_media
from app.modules.catalog.models import Category
from app.modules.content.models import BlogPost, Faq, Page, Setting
from app.modules.content.starter import (
    PAGES,
    add_faqs,
    add_pages,
    add_posts,
    add_web_home,
    not_added_before,
    page_values,
)
from app.modules.notifications.models import NotificationTemplate
from app.modules.notifications.service import DEFAULT_SMS
from app.modules.promotions.models import HomeSection
from app.seed import CATEGORY_GRID_LIMIT, default_home_sections, seed_home_sections
from scripts.copied_text import is_mostly_copied
from scripts.import_scraped import load_json
from scripts.refresh_catalog import LINK_TEXT
from scripts.refresh_report import Change, note

REPLACED = "replace_copied_text"
PAGE_FIELDS = ("title_en", "title_bn", "seo_description", "content_en", "content_bn", "is_active")
FAQ_FIELDS = ("group", "question_en", "answer_en", "question_bn", "answer_bn", "sort_order")
# Typed in by older versions of app.seed. Nobody answers them.
MADE_UP_CONTACTS = {"phone": "+8801700000000", "email": "care@shecozy.com.bd"}


async def clean_content(db: AsyncSession, data_dir: Path) -> list[Change]:
    return [
        *await _clean_pages(db, data_dir),
        *await _clean_faqs(db, data_dir),
        *await _clean_posts(db, data_dir),
        await _renew_home(db),
        *await _clean_store_profile(db),
        await _renew_messages(db),
    ]


def _values(row: Any, fields: tuple[str, ...]) -> dict[str, Any]:
    return {field: getattr(row, field) for field in fields}


async def _clean_pages(db: AsyncSession, data_dir: Path) -> list[Change]:
    originals = [spec.get("content_en") for spec in load_json(data_dir / "pages.json")]
    starters = {page.slug: page for page in PAGES}
    replaced, hidden, kept = [], [], []
    for page in (await db.execute(select(Page).order_by(Page.slug))).scalars():
        starter = starters.get(page.slug)
        if not is_mostly_copied(page.content_en, originals):
            kept.append(page.slug)
        elif starter or page.is_active:
            # A page that staff have hidden gets the original text too, but stays hidden.
            new = {**page_values(starter), "is_active": page.is_active} if starter else {"is_active": False}
            record_audit(db, None, REPLACED, "pages", page.id, before=_values(page, PAGE_FIELDS), after=new)
            for field, value in new.items():
                setattr(page, field, value)
            (replaced if starter else hidden).append(page.slug)
    await db.flush()
    await not_added_before(db, "starter_page", replaced)
    added = await add_pages(db)
    return [
        Change(len(replaced), "copied pages get an original text (old text: audit log)", replaced),
        Change(len(hidden), "copied pages hidden, because there is no original text for them", hidden),
        Change(len(added), "missing pages added", added),
        note(len(kept), "pages without copied text", kept),
    ]


async def _clean_faqs(db: AsyncSession, data_dir: Path) -> list[Change]:
    originals = [spec.get("answer_en") for spec in load_json(data_dir / "faqs.json")]
    faqs = (await db.execute(select(Faq).order_by(Faq.id))).scalars()
    copied = [faq for faq in faqs if is_mostly_copied(faq.answer_en, originals)]
    old_questions = [faq.question_en for faq in copied]
    for faq in copied:
        record_audit(db, None, REPLACED, "faqs", faq.id, before=_values(faq, FAQ_FIELDS))
    added = await add_faqs(db, rewrite=copied)
    # A question can't be hidden, so a copied one goes when no original text is left to put in its place.
    left_over = copied[len(added) :]
    for faq in left_over:
        await db.delete(faq)
    await db.flush()
    rewritten = len(copied) - len(left_over)
    return [
        Change(rewritten, "copied questions rewritten (old text: audit log)", old_questions[:rewritten]),
        Change(len(left_over), "copied questions removed (old text: audit log)", old_questions[rewritten:]),
        Change(len(added) - rewritten, "original questions added to the FAQ"),
    ]


async def _clean_posts(db: AsyncSession, data_dir: Path) -> list[Change]:
    originals = [spec.get("content_html") for spec in load_json(data_dir / "blogs.json")]
    hidden, covers = [], []
    for post in (await db.execute(select(BlogPost).order_by(BlogPost.id))).scalars():
        if is_mostly_copied(post.content_html, originals):
            if post.status == "published":
                post.status, post.published_at = "draft", None
                hidden.append(post.title)
        elif is_copied_media(post.cover_url):
            post.cover_url = None
            covers.append(post.title)
    await db.flush()
    added = await add_posts(db)
    return [
        Change(len(hidden), "copied blog posts unpublished (kept as drafts)", hidden),
        Change(len(covers), "of your own blog posts lose a copied cover picture", covers),
        Change(len(added), "original blog posts added", added),
    ]


async def _renew_home(db: AsyncSession) -> Change:
    """The website gets the new home page. The old default one stays for the mobile app.

    Sections that staff added or changed keep showing in both.
    """
    await seed_home_sections(db)
    fixed = {(kind, title): config for kind, title, config in default_home_sections([])}
    names = {slug: name for slug, name in await db.execute(select(Category.slug, Category.name_en))}
    for section in (await db.execute(select(HomeSection).where(HomeSection.platform == "both"))).scalars():
        slug = section.config.get("category")
        title = (section.title_en or "").strip().lower()
        name = names.get(slug, section.title_en)
        is_category_grid = (
            title != ""  # staff made it: the default ones all have a title
            and section.config == {"category": slug, "limit": CATEGORY_GRID_LIMIT}
            and title in (LINK_TEXT, name.strip().lower())
        )
        if is_category_grid:
            section.title_en = name
        if is_category_grid or fixed.get((section.type, section.title_en)) == section.config:
            section.platform = "app"
    await db.flush()
    is_new = await add_web_home(db)
    return Change(int(is_new), "new home page for the website (Admin > Homepage sections)")


async def _clean_store_profile(db: AsyncSession) -> list[Change]:
    setting = await db.get(Setting, STORE_KEY)
    saved = setting.value if setting and isinstance(setting.value, dict) else {}
    whatsapp = await db.get(Setting, WHATSAPP_KEY)
    # Only the first run fills gaps: a contact that an admin clears later on stays cleared.
    is_first_run = bool(await not_added_before(db, "starter_contacts", [STORE_KEY]))
    filled = [
        field
        for field in STORE_CONTACTS
        if saved.get(field, "") == MADE_UP_CONTACTS.get(field) or (is_first_run and not saved.get(field))
    ]
    if setting and (filled or not setting.is_public):
        setting.value = {**saved, **{field: STORE_CONTACTS[field] for field in filled}}
        setting.is_public = True
    if whatsapp and is_first_run and not whatsapp.value:
        whatsapp.value, whatsapp.is_public = STORE_WHATSAPP, True
        filled.append(WHATSAPP_KEY)
    await db.flush()
    return [Change(len(filled), "contact details filled in (Admin > Settings > Store profile)", filled)]


async def _renew_messages(db: AsyncSession) -> Change:
    """SMS texts that staff never changed say the saved shop name from now on, not a typed-in one."""
    renewed = []
    templates = select(NotificationTemplate).where(NotificationTemplate.channel == "sms")
    for template in (await db.execute(templates)).scalars():
        current = DEFAULT_SMS.get(template.code)
        if current and template.body == current.replace("{store}", STORE_NAME) != current:
            template.body = current
            renewed.append(template.code)
    await db.flush()
    return Change(len(renewed), "SMS texts use the shop name saved in Settings")
