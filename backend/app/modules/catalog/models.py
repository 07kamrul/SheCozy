from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Table,
    Text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, IdMixin, TimestampMixin

product_categories = Table(
    "product_categories",
    Base.metadata,
    Column("product_id", ForeignKey("products.id", ondelete="CASCADE"), primary_key=True),
    Column("category_id", ForeignKey("categories.id", ondelete="CASCADE"), primary_key=True, index=True),
)

variant_attribute_values = Table(
    "variant_attribute_values",
    Base.metadata,
    Column("variant_id", ForeignKey("product_variants.id", ondelete="CASCADE"), primary_key=True),
    Column("attribute_value_id", ForeignKey("attribute_values.id"), primary_key=True, index=True),
)


class SizeChart(IdMixin, TimestampMixin, Base):
    __tablename__ = "size_charts"
    name: Mapped[str] = mapped_column(String(80))
    content: Mapped[dict[str, Any]] = mapped_column(JSONB)  # {"tabs":[{"title","columns","rows","note"}]}


class Category(IdMixin, TimestampMixin, Base):
    __tablename__ = "categories"
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), index=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    name_en: Mapped[str] = mapped_column(String(120))
    name_bn: Mapped[str | None] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text)
    image_url: Mapped[str | None] = mapped_column(String(500))
    icon_url: Mapped[str | None] = mapped_column(String(500))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    size_chart_id: Mapped[int | None] = mapped_column(ForeignKey("size_charts.id"))
    seo_title: Mapped[str | None] = mapped_column(String(160))
    seo_description: Mapped[str | None] = mapped_column(String(320))


class Brand(IdMixin, TimestampMixin, Base):
    __tablename__ = "brands"
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    logo_url: Mapped[str | None] = mapped_column(String(500))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Attribute(IdMixin, Base):
    __tablename__ = "attributes"
    code: Mapped[str] = mapped_column(String(30), unique=True)
    name_en: Mapped[str] = mapped_column(String(60))
    name_bn: Mapped[str | None] = mapped_column(String(60))
    display: Mapped[str] = mapped_column(String(10), default="button")  # button | swatch
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    values: Mapped[list["AttributeValue"]] = relationship(
        back_populates="attribute", lazy="selectin", order_by="AttributeValue.sort_order"
    )


class AttributeValue(IdMixin, Base):
    __tablename__ = "attribute_values"
    attribute_id: Mapped[int] = mapped_column(ForeignKey("attributes.id", ondelete="CASCADE"), index=True)
    value: Mapped[str] = mapped_column(String(60))
    label_en: Mapped[str] = mapped_column(String(60))
    label_bn: Mapped[str | None] = mapped_column(String(60))
    color_hex: Mapped[str | None] = mapped_column(String(7))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    attribute: Mapped[Attribute] = relationship(back_populates="values", lazy="selectin")


class Product(IdMixin, TimestampMixin, Base):
    __tablename__ = "products"
    slug: Mapped[str] = mapped_column(String(200), unique=True)
    name_en: Mapped[str] = mapped_column(String(200))
    name_bn: Mapped[str | None] = mapped_column(String(200))
    short_description: Mapped[str | None] = mapped_column(String(500))
    short_description_bn: Mapped[str | None] = mapped_column(String(500))
    description_html: Mapped[str | None] = mapped_column(Text)
    description_html_bn: Mapped[str | None] = mapped_column(Text)
    brand_id: Mapped[int | None] = mapped_column(ForeignKey("brands.id"), index=True)
    primary_category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"), index=True)
    unit: Mapped[str] = mapped_column(String(10), default="pcs")
    status: Mapped[str] = mapped_column(String(10), default="draft")  # draft | active | archived
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(40)), default=list)
    size_chart_id: Mapped[int | None] = mapped_column(ForeignKey("size_charts.id"))
    avg_rating: Mapped[Decimal] = mapped_column(Numeric(2, 1), default=Decimal("0"))
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    sold_count: Mapped[int] = mapped_column(Integer, default=0)
    view_count: Mapped[int] = mapped_column(Integer, default=0)
    seo_title: Mapped[str | None] = mapped_column(String(160))
    seo_description: Mapped[str | None] = mapped_column(String(320))
    video_url: Mapped[str | None] = mapped_column(String(500))  # https YouTube/MP4 shown in the PDP gallery
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    brand: Mapped[Brand | None] = relationship(lazy="selectin")
    categories: Mapped[list[Category]] = relationship(secondary=product_categories, lazy="selectin")
    images: Mapped[list["ProductImage"]] = relationship(
        lazy="selectin", order_by="ProductImage.sort_order", cascade="all, delete-orphan"
    )
    variants: Mapped[list["ProductVariant"]] = relationship(
        back_populates="product", lazy="selectin", order_by="ProductVariant.id", cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index("ix_products_status_published", "status", "published_at"),
        Index("ix_products_name_en_trgm", "name_en", postgresql_using="gin",
              postgresql_ops={"name_en": "gin_trgm_ops"}),
    )


class ProductImage(IdMixin, Base):
    __tablename__ = "product_images"
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    url: Mapped[str] = mapped_column(String(500))
    alt: Mapped[str | None] = mapped_column(String(200))
    color_value_id: Mapped[int | None] = mapped_column(ForeignKey("attribute_values.id"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    embedding: Mapped[list[float] | None] = mapped_column(ARRAY(Float))


class ProductVariant(IdMixin, TimestampMixin, Base):
    __tablename__ = "product_variants"
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    sku: Mapped[str] = mapped_column(String(64), unique=True)
    barcode: Mapped[str | None] = mapped_column(String(64))
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    compare_at_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    cost_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    weight_grams: Mapped[int] = mapped_column(Integer, default=150)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    product: Mapped[Product] = relationship(back_populates="variants", lazy="selectin")
    values: Mapped[list[AttributeValue]] = relationship(secondary=variant_attribute_values, lazy="selectin")

    @property
    def _ordered_values(self) -> list[AttributeValue]:
        return sorted(self.values, key=lambda v: (v.attribute.sort_order, v.attribute_id))

    @property
    def label(self) -> str:
        return " / ".join(v.label_en for v in self._ordered_values)

    @property
    def label_bn(self) -> str:
        """The same in Bangla. What has no Bangla name keeps its English one, as the size 34 does."""
        return " / ".join(v.label_bn or v.label_en for v in self._ordered_values)


class ProductQuestion(IdMixin, TimestampMixin, Base):
    __tablename__ = "product_questions"
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    guest_name: Mapped[str | None] = mapped_column(String(80))
    question: Mapped[str] = mapped_column(String(1000))
    answer: Mapped[str | None] = mapped_column(String(2000))
    status: Mapped[str] = mapped_column(String(10), default="pending")  # pending | published | rejected


class Review(IdMixin, TimestampMixin, Base):
    __tablename__ = "reviews"
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    order_item_id: Mapped[int | None] = mapped_column(ForeignKey("order_items.id"), unique=True)
    rating: Mapped[int] = mapped_column(SmallInteger)
    title: Mapped[str | None] = mapped_column(String(120))
    body: Mapped[str | None] = mapped_column(String(3000))
    image_urls: Mapped[list[str]] = mapped_column(ARRAY(String(500)), default=list)
    status: Mapped[str] = mapped_column(String(10), default="pending")
    is_verified_purchase: Mapped[bool] = mapped_column(Boolean, default=False)
    reply: Mapped[str | None] = mapped_column(String(2000))
