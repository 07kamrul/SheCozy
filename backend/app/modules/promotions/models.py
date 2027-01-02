from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, Numeric, String, func
from sqlalchemy.dialects.postgresql import ARRAY, CITEXT, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, IdMixin, TimestampMixin


class Coupon(IdMixin, TimestampMixin, Base):
    __tablename__ = "coupons"
    code: Mapped[str] = mapped_column(CITEXT, unique=True)
    description: Mapped[str | None] = mapped_column(String(255))
    type: Mapped[str] = mapped_column(String(15))  # percent | fixed | free_shipping
    value: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    min_order_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    max_discount_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    usage_limit: Mapped[int | None] = mapped_column(Integer)
    per_customer_limit: Mapped[int | None] = mapped_column(Integer, default=1)
    first_order_only: Mapped[bool] = mapped_column(Boolean, default=False)
    scope: Mapped[str] = mapped_column(String(12), default="all")  # all | categories | products
    scope_ids: Mapped[list[int]] = mapped_column(ARRAY(BigInteger), default=list)
    affiliate_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class CouponRedemption(IdMixin, Base):
    __tablename__ = "coupon_redemptions"
    coupon_id: Mapped[int] = mapped_column(ForeignKey("coupons.id"), index=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), unique=True)
    phone: Mapped[str] = mapped_column(String(15), index=True)
    discount_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Campaign(IdMixin, TimestampMixin, Base):
    __tablename__ = "campaigns"
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    name_bn: Mapped[str | None] = mapped_column(String(120))
    type: Mapped[str] = mapped_column(String(15), default="flash_deal")  # flash_deal | collection
    banner_url: Mapped[str | None] = mapped_column(String(500))
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    products: Mapped[list["CampaignProduct"]] = relationship(
        lazy="selectin", cascade="all, delete-orphan", order_by="CampaignProduct.sort_order"
    )


class CampaignProduct(Base):
    __tablename__ = "campaign_products"
    campaign_id: Mapped[int] = mapped_column(ForeignKey("campaigns.id", ondelete="CASCADE"), primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), primary_key=True)
    discount_percent: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class Banner(IdMixin, TimestampMixin, Base):
    __tablename__ = "banners"
    placement: Mapped[str] = mapped_column(
        String(20), default="home_hero"
    )  # home_hero | home_side | category_top | footer_strip
    title: Mapped[str | None] = mapped_column(String(120))
    image_desktop: Mapped[str] = mapped_column(String(500))
    image_mobile: Mapped[str | None] = mapped_column(String(500))
    link_url: Mapped[str | None] = mapped_column(String(500))
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class HomeSection(IdMixin, TimestampMixin, Base):
    __tablename__ = "home_sections"
    type: Mapped[str] = mapped_column(
        String(20)
    )  # banner_slider|category_tiles|flash_deal|product_grid|product_carousel|more_to_love
    title_en: Mapped[str | None] = mapped_column(String(120))
    title_bn: Mapped[str | None] = mapped_column(String(120))
    config: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    platform: Mapped[str] = mapped_column(String(5), default="both")  # web | app | both
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
