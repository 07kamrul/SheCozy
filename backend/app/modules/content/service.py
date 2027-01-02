"""CMS content use cases: pages, FAQs, blog, settings, newsletter and contact form."""

import csv
import io
from collections.abc import Iterator
from datetime import UTC, datetime
from email.utils import parseaddr
from typing import Any

from pydantic import ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.errors import AppError, Conflict, NotFound
from app.core.rate_limit import enforce_limit
from app.core.security import normalize_phone
from app.core.tasks import enqueue
from app.core.text import sanitize_html, slugify
from app.modules.content.caching import invalidate_content_cache
from app.modules.content.models import BlogCategory, BlogPost, Faq, NewsletterSubscriber, Page, Setting
from app.modules.content.schemas import (
    AppConfigOut,
    BlogPostCreate,
    BlogPostUpdate,
    ContactIn,
    FaqGroupOut,
    FaqOut,
)

APP_CONFIG_KEY = "app_config"
SUPPORT_EMAIL_KEY = "support_email"
CONTACT_LIMIT_PER_PHONE = 3
CONTACT_WINDOW_SECONDS = 3600
PUBLISHED = "published"
POST_HTML_FIELDS = ("content_html", "content_html_bn")


# --- Pages & FAQs ---
async def get_active_page(db: AsyncSession, slug: str) -> Page:
    page = (
        await db.execute(select(Page).where(Page.slug == slug, Page.is_active.is_(True)))
    ).scalar_one_or_none()
    if page is None:
        raise NotFound("Page not found")
    return page


async def grouped_faqs(db: AsyncSession) -> list[FaqGroupOut]:
    rows = (await db.execute(select(Faq).order_by(Faq.group, Faq.sort_order, Faq.id))).scalars().all()
    groups: dict[str, list[FaqOut]] = {}
    for row in rows:
        groups.setdefault(row.group, []).append(FaqOut.model_validate(row))
    return [FaqGroupOut(group=name, items=items) for name, items in groups.items()]


# --- Blog (public) ---
async def list_published_posts(
    db: AsyncSession, category_slug: str | None, offset: int, limit: int, q: str | None = None
) -> tuple[list[BlogPost], int]:
    stmt = select(BlogPost).where(BlogPost.status == PUBLISHED)
    if category_slug:
        stmt = stmt.join(BlogCategory, BlogCategory.id == BlogPost.category_id).where(
            BlogCategory.slug == category_slug
        )
    if q and q.strip():
        term = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{term}%"
        searched = (BlogPost.title, BlogPost.excerpt, BlogPost.title_bn, BlogPost.excerpt_bn)
        stmt = stmt.where(or_(*(column.ilike(pattern, escape="\\") for column in searched)))
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = await db.execute(
        stmt.order_by(BlogPost.published_at.desc(), BlogPost.id.desc()).offset(offset).limit(limit)
    )
    return list(rows.scalars().all()), total


async def get_published_post(db: AsyncSession, slug: str) -> BlogPost:
    stmt = select(BlogPost).where(BlogPost.slug == slug, BlogPost.status == PUBLISHED)
    post = (await db.execute(stmt)).scalar_one_or_none()
    if post is None:
        raise NotFound("Blog post not found")
    return post


async def list_blog_categories(db: AsyncSession) -> list[BlogCategory]:
    return list((await db.execute(select(BlogCategory).order_by(BlogCategory.name))).scalars().all())


# --- Blog (admin) ---
async def admin_list_posts(
    db: AsyncSession, status: str | None, q: str | None, offset: int, limit: int
) -> tuple[list[BlogPost], int]:
    stmt = select(BlogPost)
    if status:
        stmt = stmt.where(BlogPost.status == status)
    if q:
        stmt = stmt.where(or_(BlogPost.title.ilike(f"%{q}%"), BlogPost.title_bn.ilike(f"%{q}%")))
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = await db.execute(stmt.order_by(BlogPost.id.desc()).offset(offset).limit(limit))
    return list(rows.scalars().all()), total


async def get_post(db: AsyncSession, post_id: int) -> BlogPost:
    post = await db.get(BlogPost, post_id)
    if post is None:
        raise NotFound("Blog post not found")
    return post


def _post_values(
    data: dict[str, Any], current_status: str | None, published_at: datetime | None
) -> dict[str, Any]:
    """Sanitize HTML and stamp published_at on the first transition to published."""
    cleaned = {field: sanitize_html(data[field]) for field in POST_HTML_FIELDS if field in data}
    values = {**data, **cleaned}
    if values.get("status") == PUBLISHED and current_status != PUBLISHED and published_at is None:
        values["published_at"] = datetime.now(UTC)
    return values


async def _save(db: AsyncSession, message: str) -> None:
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise Conflict(message) from exc


async def create_post(db: AsyncSession, body: BlogPostCreate, actor_id: int) -> BlogPost:
    data = body.model_dump()
    data["slug"] = data["slug"] or slugify(body.title)
    post = BlogPost(**_post_values(data, None, None), author_id=actor_id)
    db.add(post)
    await _save(db, "A post with this slug already exists or the category is invalid")
    record_audit(db, actor_id, "create", "blog_posts", post.id, after=body.model_dump(mode="json"))
    await db.commit()
    await invalidate_content_cache()
    await db.refresh(post)
    return post


async def update_post(db: AsyncSession, post_id: int, body: BlogPostUpdate, actor_id: int) -> BlogPost:
    post = await get_post(db, post_id)
    changes = _post_values(body.model_dump(exclude_unset=True), post.status, post.published_at)
    before = {k: str(getattr(post, k)) for k in changes}
    for key, value in changes.items():
        setattr(post, key, value)
    await _save(db, "A post with this slug already exists or the category is invalid")
    record_audit(
        db,
        actor_id,
        "update",
        "blog_posts",
        post_id,
        before=before,
        after=body.model_dump(mode="json", exclude_unset=True),
    )
    await db.commit()
    await invalidate_content_cache()
    await db.refresh(post)
    return post


async def delete_post(db: AsyncSession, post_id: int, actor_id: int) -> None:
    post = await get_post(db, post_id)
    await db.delete(post)
    record_audit(db, actor_id, "delete", "blog_posts", post_id)
    await db.commit()
    await invalidate_content_cache()


# --- Settings ---
async def public_settings(db: AsyncSession) -> dict[str, Any]:
    rows = (
        await db.execute(select(Setting).where(Setting.is_public.is_(True)).order_by(Setting.key))
    ).scalars()
    return {row.key: row.value for row in rows}


async def app_config(db: AsyncSession) -> AppConfigOut:
    setting = await db.get(Setting, APP_CONFIG_KEY)
    value = setting.value if setting and isinstance(setting.value, dict) else {}
    return AppConfigOut.model_validate(value)


async def list_settings(db: AsyncSession) -> list[Setting]:
    return list((await db.execute(select(Setting).order_by(Setting.key))).scalars().all())


async def get_setting(db: AsyncSession, key: str) -> Setting:
    setting = await db.get(Setting, key)
    if setting is None:
        raise NotFound("Setting not found")
    return setting


def _validate_app_config(value: Any) -> None:
    if not isinstance(value, dict):
        raise AppError("app_config must be a JSON object", code="INVALID_SETTING")
    try:
        AppConfigOut.model_validate(value)
    except ValidationError as exc:
        messages = [f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors()]
        raise AppError(
            "Invalid app_config value", code="INVALID_SETTING", details={"errors": messages}
        ) from exc


async def put_setting(
    db: AsyncSession, key: str, value: Any, is_public: bool | None, actor_id: int
) -> Setting:
    if key == APP_CONFIG_KEY:
        _validate_app_config(value)
    setting = await db.get(Setting, key)
    before = {"value": setting.value, "is_public": setting.is_public} if setting else None
    if setting is None:
        setting = Setting(key=key, value=value, is_public=bool(is_public))
        db.add(setting)
    else:
        setting.value = value
        if is_public is not None:
            setting.is_public = is_public
    record_audit(
        db,
        actor_id,
        "update",
        "settings",
        key,
        before=before,
        after={"value": value, "is_public": setting.is_public},
    )
    await db.commit()
    await invalidate_content_cache()
    await db.refresh(setting)
    return setting


# --- Newsletter ---
async def subscribe(db: AsyncSession, email: str) -> None:
    stmt = insert(NewsletterSubscriber).values(email=email.strip().lower())
    await db.execute(stmt.on_conflict_do_nothing(index_elements=["email"]))
    await db.commit()


async def list_subscribers(
    db: AsyncSession, q: str | None, offset: int, limit: int
) -> tuple[list[NewsletterSubscriber], int]:
    stmt = select(NewsletterSubscriber)
    if q and q.strip():
        term = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        stmt = stmt.where(NewsletterSubscriber.email.ilike(f"%{term}%", escape="\\"))
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    ordered = stmt.order_by(NewsletterSubscriber.created_at.desc(), NewsletterSubscriber.id.desc())
    rows = (await db.execute(ordered.offset(offset).limit(limit))).scalars().all()
    return list(rows), total


async def newsletter_csv(db: AsyncSession) -> Iterator[str]:
    rows = (
        await db.execute(
            select(NewsletterSubscriber.email, NewsletterSubscriber.created_at).order_by(
                NewsletterSubscriber.id
            )
        )
    ).all()

    def _generate() -> Iterator[str]:
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(["email", "subscribed_at"])
        for email, created_at in rows:
            writer.writerow([email, created_at.isoformat() if created_at else ""])
        yield buffer.getvalue()

    return _generate()


# --- Contact ---
async def _support_email(db: AsyncSession) -> str:
    """CONTACT_RECIPIENT wins, then the admin's support-email setting, then the sender address."""
    recipient = get_settings().contact_recipient
    if recipient:
        return recipient
    setting = await db.get(Setting, SUPPORT_EMAIL_KEY)
    if setting and isinstance(setting.value, str) and "@" in setting.value:
        return setting.value
    return parseaddr(get_settings().email_sender)[1]


async def submit_contact(db: AsyncSession, body: ContactIn) -> None:
    phone = normalize_phone(body.phone)
    await enforce_limit(
        f"contact:{phone}",
        CONTACT_LIMIT_PER_PHONE,
        CONTACT_WINDOW_SECONDS,
        "You have sent several messages recently. We will get back to you soon.",
    )
    lines = [f"Name: {body.name}", f"Phone: {phone}", f"Email: {body.email or '-'}", "", body.message]
    enqueue(
        "notifications.send_email",
        to=await _support_email(db),
        subject=f"Contact form: {body.name}",
        body="\n".join(lines),
    )
