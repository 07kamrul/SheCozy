from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import BigInteger, Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, func
from sqlalchemy.dialects.postgresql import CITEXT, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin, TimestampMixin


class Page(IdMixin, TimestampMixin, Base):
    __tablename__ = "pages"
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    title_en: Mapped[str] = mapped_column(String(200))
    title_bn: Mapped[str | None] = mapped_column(String(200))
    content_en: Mapped[str] = mapped_column(Text, default="")
    content_bn: Mapped[str | None] = mapped_column(Text)
    seo_description: Mapped[str | None] = mapped_column(String(320))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Faq(IdMixin, Base):
    __tablename__ = "faqs"
    group: Mapped[str] = mapped_column(String(60), default="General")
    question_en: Mapped[str] = mapped_column(String(300))
    answer_en: Mapped[str] = mapped_column(Text)
    question_bn: Mapped[str | None] = mapped_column(String(300))
    answer_bn: Mapped[str | None] = mapped_column(Text)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class ImportedItem(Base):
    """Source items already loaded from datastored/, so ones deleted or renamed in admin are not re-added."""

    __tablename__ = "imported_items"
    kind: Mapped[str] = mapped_column(String(20), primary_key=True)
    key: Mapped[str] = mapped_column(String(500), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MediaAsset(IdMixin, TimestampMixin, Base):
    """Database index of every image file stored under UPLOAD_DIR."""

    __tablename__ = "media_assets"
    url: Mapped[str] = mapped_column(String(500), unique=True, index=True)
    relative_path: Mapped[str] = mapped_column(String(500))
    folder: Mapped[str] = mapped_column(String(120), index=True)
    original_filename: Mapped[str | None] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(100), default="image/webp")
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0)
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    sha256: Mapped[str | None] = mapped_column(String(64), index=True)
    source: Mapped[str] = mapped_column(String(20), default="upload")  # upload | datastored | bundle
    uploaded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class CatalogSyncRun(IdMixin, Base):
    """Persistent history of deploy, manual, and bundle catalog migrations."""

    __tablename__ = "catalog_sync_runs"
    state: Mapped[str] = mapped_column(String(20), index=True)  # running | succeeded | failed
    stage: Mapped[str] = mapped_column(String(40), default="init")
    source: Mapped[str] = mapped_column(String(20), default="startup")  # startup | manual | bundle | scrape
    exit_code: Mapped[int] = mapped_column(Integer, default=0)
    message: Mapped[str] = mapped_column(String(500), default="")
    media_root: Mapped[str | None] = mapped_column(String(500))
    summary: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    log_tail: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class BlogCategory(IdMixin, Base):
    __tablename__ = "blog_categories"
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    name: Mapped[str] = mapped_column(String(120))


class BlogPost(IdMixin, TimestampMixin, Base):
    __tablename__ = "blog_posts"
    slug: Mapped[str] = mapped_column(String(200), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    excerpt: Mapped[str | None] = mapped_column(String(500))
    content_html: Mapped[str] = mapped_column(Text, default="")
    title_bn: Mapped[str | None] = mapped_column(String(200))
    excerpt_bn: Mapped[str | None] = mapped_column(String(500))
    content_html_bn: Mapped[str | None] = mapped_column(Text)
    cover_url: Mapped[str | None] = mapped_column(String(500))
    category_id: Mapped[int | None] = mapped_column(ForeignKey("blog_categories.id"))
    author_id: Mapped[int | None] = mapped_column(BigInteger)
    locale: Mapped[str] = mapped_column(String(2), default="bn")
    status: Mapped[str] = mapped_column(String(10), default="draft")  # draft | published
    seo_title: Mapped[str | None] = mapped_column(String(160))
    seo_description: Mapped[str | None] = mapped_column(String(320))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[Any] = mapped_column(JSONB)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False)


class NewsletterSubscriber(IdMixin, Base):
    __tablename__ = "newsletter_subscribers"
    email: Mapped[str] = mapped_column(CITEXT, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Expense(IdMixin, TimestampMixin, Base):
    __tablename__ = "expenses"
    category: Mapped[str] = mapped_column(String(20))  # ads | packaging | salary | rent | courier | other
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    spent_on: Mapped[date] = mapped_column(Date, index=True)
    note: Mapped[str | None] = mapped_column(String(255))
    created_by: Mapped[int | None] = mapped_column(BigInteger)


class AffiliateApplication(IdMixin, TimestampMixin, Base):
    __tablename__ = "affiliate_applications"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    full_address: Mapped[str] = mapped_column(String(255))
    channel_description: Mapped[str] = mapped_column(String(1000))
    commission_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("5"))
    status: Mapped[str] = mapped_column(String(10), default="pending")  # pending | approved | rejected
