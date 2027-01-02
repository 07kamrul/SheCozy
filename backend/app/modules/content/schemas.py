"""Request/response schemas for CMS content, settings, newsletter, contact and affiliates."""

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field

from app.core.responses import Schema

SLUG_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
SETTING_KEY_PATTERN = r"^[a-z0-9_.]{2,60}$"
ExpenseCategory = Literal["ads", "packaging", "salary", "rent", "courier", "other"]


# --- Pages ---
class PageOut(Schema):
    id: int
    slug: str
    title_en: str
    title_bn: str | None
    content_en: str
    content_bn: str | None
    seo_description: str | None
    is_active: bool
    updated_at: datetime | None = None


class PageCreate(BaseModel):
    slug: str = Field(min_length=2, max_length=120, pattern=SLUG_PATTERN)
    title_en: str = Field(min_length=1, max_length=200)
    title_bn: str | None = Field(None, max_length=200)
    content_en: str = Field("", max_length=100_000)
    content_bn: str | None = Field(None, max_length=100_000)
    seo_description: str | None = Field(None, max_length=320)
    is_active: bool = True


class PageUpdate(BaseModel):
    slug: str | None = Field(None, min_length=2, max_length=120, pattern=SLUG_PATTERN)
    title_en: str | None = Field(None, min_length=1, max_length=200)
    title_bn: str | None = Field(None, max_length=200)
    content_en: str | None = Field(None, max_length=100_000)
    content_bn: str | None = Field(None, max_length=100_000)
    seo_description: str | None = Field(None, max_length=320)
    is_active: bool | None = None


# --- FAQs ---
class FaqOut(Schema):
    id: int
    group: str
    question_en: str
    answer_en: str
    question_bn: str | None
    answer_bn: str | None
    sort_order: int


class FaqCreate(BaseModel):
    group: str = Field("General", min_length=1, max_length=60)
    question_en: str = Field(min_length=3, max_length=300)
    answer_en: str = Field(min_length=1, max_length=5000)
    question_bn: str | None = Field(None, max_length=300)
    answer_bn: str | None = Field(None, max_length=5000)
    sort_order: int = Field(0, ge=0, le=10_000)


class FaqUpdate(BaseModel):
    group: str | None = Field(None, min_length=1, max_length=60)
    question_en: str | None = Field(None, min_length=3, max_length=300)
    answer_en: str | None = Field(None, min_length=1, max_length=5000)
    question_bn: str | None = Field(None, max_length=300)
    answer_bn: str | None = Field(None, max_length=5000)
    sort_order: int | None = Field(None, ge=0, le=10_000)


class FaqGroupOut(BaseModel):
    group: str
    items: list[FaqOut]


# --- Blog ---
class BlogCategoryOut(Schema):
    id: int
    slug: str
    name: str


class BlogCategoryCreate(BaseModel):
    slug: str = Field(min_length=2, max_length=120, pattern=SLUG_PATTERN)
    name: str = Field(min_length=1, max_length=120)


class BlogCategoryUpdate(BaseModel):
    slug: str | None = Field(None, min_length=2, max_length=120, pattern=SLUG_PATTERN)
    name: str | None = Field(None, min_length=1, max_length=120)


class BlogPostSummary(Schema):
    id: int
    slug: str
    title: str
    excerpt: str | None
    title_bn: str | None
    excerpt_bn: str | None
    cover_url: str | None
    category_id: int | None
    locale: str
    published_at: datetime | None


class BlogPostOut(BlogPostSummary):
    content_html: str
    content_html_bn: str | None
    seo_title: str | None
    seo_description: str | None


class AdminBlogPostOut(BlogPostOut):
    status: str
    author_id: int | None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class BlogPostCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    slug: str | None = Field(None, min_length=2, max_length=200, pattern=SLUG_PATTERN)
    excerpt: str | None = Field(None, max_length=500)
    content_html: str = Field("", max_length=200_000)
    title_bn: str | None = Field(None, max_length=200)
    excerpt_bn: str | None = Field(None, max_length=500)
    content_html_bn: str | None = Field(None, max_length=200_000)
    cover_url: str | None = Field(None, max_length=500)
    category_id: int | None = Field(None, ge=1)
    locale: Literal["en", "bn"] = "bn"
    status: Literal["draft", "published"] = "draft"
    seo_title: str | None = Field(None, max_length=160)
    seo_description: str | None = Field(None, max_length=320)


class BlogPostUpdate(BaseModel):
    title: str | None = Field(None, min_length=2, max_length=200)
    slug: str | None = Field(None, min_length=2, max_length=200, pattern=SLUG_PATTERN)
    excerpt: str | None = Field(None, max_length=500)
    content_html: str | None = Field(None, max_length=200_000)
    title_bn: str | None = Field(None, max_length=200)
    excerpt_bn: str | None = Field(None, max_length=500)
    content_html_bn: str | None = Field(None, max_length=200_000)
    cover_url: str | None = Field(None, max_length=500)
    category_id: int | None = Field(None, ge=1)
    locale: Literal["en", "bn"] | None = None
    status: Literal["draft", "published"] | None = None
    seo_title: str | None = Field(None, max_length=160)
    seo_description: str | None = Field(None, max_length=320)


# --- Expenses ---
class ExpenseOut(Schema):
    id: int
    category: str
    amount: Decimal
    spent_on: date
    note: str | None
    created_by: int | None


class ExpenseCreate(BaseModel):
    category: ExpenseCategory
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    spent_on: date
    note: str | None = Field(None, max_length=255)


class ExpenseUpdate(BaseModel):
    category: ExpenseCategory | None = None
    amount: Decimal | None = Field(None, gt=0, max_digits=12, decimal_places=2)
    spent_on: date | None = None
    note: str | None = Field(None, max_length=255)


# --- Settings ---
class SettingOut(Schema):
    key: str
    value: Any
    is_public: bool


class StorefrontOut(BaseModel):
    url: str


class SettingIn(BaseModel):
    value: Any
    is_public: bool | None = None


class AppConfigOut(BaseModel):
    min_supported_version: str = "1.0.0"
    latest_version: str | None = None
    maintenance: bool = False
    maintenance_message: str | None = None
    feature_flags: dict[str, bool] = Field(default_factory=dict)


# --- Newsletter & contact ---
class NewsletterIn(BaseModel):
    email: EmailStr


class NewsletterSubscriberOut(Schema):
    id: int
    email: str
    created_at: datetime


class ContactIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=10, max_length=16)
    email: EmailStr | None = None
    message: str = Field(min_length=5, max_length=2000)


# --- Affiliates ---
class AffiliateApplyIn(BaseModel):
    full_address: str = Field(min_length=5, max_length=255)
    channel_description: str = Field(min_length=10, max_length=1000)


class AffiliateStats(BaseModel):
    delivered_orders: int = 0
    delivered_sales: Decimal = Decimal("0")
    commission: Decimal = Decimal("0")


class MyAffiliateOut(BaseModel):
    status: Literal["none", "pending", "approved", "rejected"]
    affiliate_code: str | None = None
    commission_percent: Decimal | None = None
    stats: AffiliateStats = Field(default_factory=AffiliateStats)


class AffiliateApplicationOut(Schema):
    id: int
    user_id: int
    full_name: str | None = None
    affiliate_code: str | None = None
    full_address: str
    channel_description: str
    commission_percent: Decimal
    status: str
    created_at: datetime | None = None


class AffiliateApproveIn(BaseModel):
    commission_percent: Decimal | None = Field(None, ge=0, le=50, max_digits=5, decimal_places=2)
