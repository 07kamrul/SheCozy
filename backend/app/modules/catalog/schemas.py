from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

from app.core.responses import Schema

ProductStatus = Literal["draft", "active", "archived"]
MAX_PRODUCT_IDS = 50
PRODUCT_IDS_PATTERN = rf"^\d{{1,12}}(,\d{{1,12}}){{0,{MAX_PRODUCT_IDS - 1}}}$"
HTTPS_URL_PATTERN = r"^https://[^\s/$.?#][^\s]*$"
VideoUrl = Annotated[str | None, Field(max_length=500, pattern=HTTPS_URL_PATTERN)]
SortKey = Literal["newest", "oldest", "price_asc", "price_desc", "best_selling", "rating"]


# ---------- shared ----------
class AttributeValueOut(Schema):
    id: int
    value: str
    label_en: str
    label_bn: str | None
    color_hex: str | None
    sort_order: int


class AttributeOut(Schema):
    id: int
    code: str
    name_en: str
    name_bn: str | None
    display: str
    sort_order: int
    values: list[AttributeValueOut]


class SizeChartOut(Schema):
    id: int
    name: str
    content: dict[str, Any]


class BrandOut(Schema):
    id: int
    slug: str
    name: str
    logo_url: str | None
    is_active: bool


class CategoryOut(Schema):
    id: int
    parent_id: int | None
    slug: str
    name_en: str
    name_bn: str | None
    description: str | None = None
    image_url: str | None
    icon_url: str | None
    sort_order: int
    is_active: bool
    is_featured: bool
    size_chart_id: int | None
    seo_title: str | None = None
    seo_description: str | None = None


class CategoryNode(CategoryOut):
    children: list["CategoryNode"] = []


class CategoryDetail(BaseModel):
    category: CategoryOut
    breadcrumb: list[CategoryOut]
    children: list[CategoryOut]
    size_chart: SizeChartOut | None


# ---------- storefront ----------
class ProductCard(BaseModel):
    id: int
    slug: str
    name_en: str
    name_bn: str | None
    image_url: str | None
    price: Decimal
    compare_at_price: Decimal | None
    discount_percent: int
    avg_rating: Decimal
    review_count: int
    in_stock: bool
    tags: list[str]


class VariantOut(BaseModel):
    id: int
    sku: str
    label: str
    label_bn: str
    price: Decimal
    compare_at_price: Decimal | None
    available: int
    in_stock: bool
    value_ids: list[int]


class ImageOut(Schema):
    id: int
    url: str
    alt: str | None
    color_value_id: int | None
    sort_order: int


class ProductDetail(BaseModel):
    id: int
    slug: str
    name_en: str
    name_bn: str | None
    short_description: str | None
    short_description_bn: str | None = None
    description_html: str | None
    description_html_bn: str | None = None
    unit: str
    brand: BrandOut | None
    categories: list[CategoryOut]
    images: list[ImageOut]
    attributes: list[AttributeOut]
    variants: list[VariantOut]
    price_min: Decimal
    price_max: Decimal
    compare_at_price: Decimal | None
    discount_percent: int
    in_stock: bool
    avg_rating: Decimal
    review_count: int
    view_count: int = 0
    active_viewers: int = 1
    tags: list[str]
    size_chart: SizeChartOut | None
    seo_title: str
    seo_description: str | None
    video_url: str | None = None


class ProductQuery(BaseModel):
    category: str | None = Field(None, max_length=120)
    q: str | None = Field(None, max_length=100)
    brand: str | None = Field(None, max_length=300, description="comma-separated brand slugs")
    size: str | None = Field(None, max_length=300, description="comma-separated size values")
    color: str | None = Field(None, max_length=300, description="comma-separated color values")
    tag: str | None = Field(None, max_length=40)
    price_min: Decimal | None = Field(None, ge=0)
    price_max: Decimal | None = Field(None, ge=0)
    in_stock: bool = False
    sold: bool = Field(False, description="only products that customers have already received")
    sort: SortKey = "newest"
    ids: str | None = Field(
        None,
        max_length=650,
        pattern=PRODUCT_IDS_PATTERN,
        description=f"comma-separated product ids (max {MAX_PRODUCT_IDS}); results keep this order",
    )

    def id_list(self) -> list[int]:
        return [int(p) for p in self.ids.split(",")] if self.ids else []

    def csv(self, field: str) -> list[str]:
        raw = getattr(self, field)
        return [p.strip() for p in raw.split(",") if p.strip()] if raw else []


class StockAlertIn(BaseModel):
    variant_id: int
    phone: str | None = Field(None, max_length=16)
    email: str | None = Field(None, max_length=120)


# ---------- admin ----------
class VariantIn(BaseModel):
    sku: str | None = Field(None, max_length=64)
    barcode: str | None = Field(None, max_length=64)
    price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    compare_at_price: Decimal | None = Field(None, gt=0)
    cost_price: Decimal = Field(Decimal("0"), ge=0)
    weight_grams: int = Field(150, ge=1, le=20000)
    is_active: bool = True
    value_ids: list[int] = Field(default_factory=list)
    opening_stock: int = Field(0, ge=0, le=100000)


class VariantUpdate(BaseModel):
    sku: str | None = Field(None, max_length=64)
    barcode: str | None = Field(None, max_length=64)
    price: Decimal | None = Field(None, gt=0)
    compare_at_price: Decimal | None = Field(None, ge=0)
    cost_price: Decimal | None = Field(None, ge=0)
    weight_grams: int | None = Field(None, ge=1)
    is_active: bool | None = None


class GenerateVariantsIn(BaseModel):
    value_ids_by_attribute: dict[str, list[int]] = Field(description="attribute code → value ids")
    price: Decimal = Field(gt=0)
    compare_at_price: Decimal | None = None
    cost_price: Decimal = Field(Decimal("0"), ge=0)
    opening_stock: int = Field(0, ge=0)


class ImageIn(BaseModel):
    url: str = Field(max_length=500)
    alt: str | None = Field(None, max_length=200)
    color_value_id: int | None = None


class ProductIn(BaseModel):
    name_en: str = Field(min_length=2, max_length=200)
    name_bn: str | None = Field(None, max_length=200)
    slug: str | None = Field(None, max_length=200, pattern=r"^[a-z0-9-]+$")
    short_description: str | None = Field(None, max_length=500)
    short_description_bn: str | None = Field(None, max_length=500)
    description_html: str | None = None
    description_html_bn: str | None = None
    brand_id: int | None = None
    primary_category_id: int
    category_ids: list[int] = Field(default_factory=list)
    unit: Literal["pcs", "set", "pair"] = "pcs"
    status: ProductStatus = "draft"
    is_featured: bool = False
    tags: list[str] = Field(default_factory=list, max_length=20)
    size_chart_id: int | None = None
    seo_title: str | None = Field(None, max_length=160)
    seo_description: str | None = Field(None, max_length=320)
    video_url: VideoUrl = None
    images: list[ImageIn] = Field(default_factory=list)
    variants: list[VariantIn] = Field(default_factory=list)


class ProductImportIn(BaseModel):
    csv: str = Field(max_length=2_000_000, description="The product list, saved as CSV")
    photos: dict[str, str | None] = Field(
        default_factory=dict, max_length=2000, description="Chosen photo files → their address once uploaded"
    )
    publish: bool = Field(False, description="Put the products on sale instead of saving drafts")
    dry_run: bool = Field(True, description="Only check the list and show what would be added")


class ImportProblemOut(BaseModel):
    row: int = Field(description="Row in the spreadsheet; 1 is the row with the column names")
    message: str


class ImportedVariantOut(BaseModel):
    size: str | None
    color: str | None
    price: Decimal
    compare_at_price: Decimal | None
    stock: int


class ImportedProductOut(BaseModel):
    row: int
    id: int | None = None  # known once it is saved
    name: str
    category: str
    photos: list[str] = Field(description="Names of the chosen files, in the order they are shown")
    variants: list[ImportedVariantOut]


class ProductImportOut(BaseModel):
    products: list[ImportedProductOut]
    errors: list[ImportProblemOut] = Field(description="Nothing is saved while there are any")
    notices: list[ImportProblemOut]
    new_sizes: list[str]
    new_colors: list[str]
    is_saved: bool


class ProductUpdate(BaseModel):
    name_en: str | None = Field(None, min_length=2, max_length=200)
    name_bn: str | None = None
    slug: str | None = Field(None, max_length=200, pattern=r"^[a-z0-9-]+$")
    short_description: str | None = None
    short_description_bn: str | None = Field(None, max_length=500)
    description_html: str | None = None
    description_html_bn: str | None = None
    brand_id: int | None = None
    primary_category_id: int | None = None
    category_ids: list[int] | None = None
    unit: Literal["pcs", "set", "pair"] | None = None
    status: ProductStatus | None = None
    is_featured: bool | None = None
    tags: list[str] | None = None
    size_chart_id: int | None = None
    seo_title: str | None = None
    seo_description: str | None = None
    video_url: VideoUrl = None
    images: list[ImageIn] | None = None


class AdminVariantOut(BaseModel):
    id: int
    sku: str
    barcode: str | None
    label: str
    price: Decimal
    compare_at_price: Decimal | None
    cost_price: Decimal
    weight_grams: int
    is_active: bool
    value_ids: list[int]
    available: int


class AdminProductOut(BaseModel):
    id: int
    slug: str
    name_en: str
    name_bn: str | None
    short_description: str | None
    short_description_bn: str | None
    description_html: str | None
    description_html_bn: str | None
    brand_id: int | None
    primary_category_id: int
    category_ids: list[int]
    unit: str
    status: str
    is_featured: bool
    tags: list[str]
    size_chart_id: int | None
    seo_title: str | None
    seo_description: str | None
    video_url: str | None = None
    images: list[ImageOut]
    variants: list[AdminVariantOut]
    total_stock: int
    created_at: datetime
    published_at: datetime | None


class AdminProductRow(BaseModel):
    id: int
    slug: str
    name_en: str
    status: str
    image_url: str | None
    category: str | None
    variant_count: int
    price_min: Decimal | None
    price_max: Decimal | None
    total_stock: int
    created_at: datetime


class BulkStatusIn(BaseModel):
    product_ids: list[int] = Field(min_length=1, max_length=500)
    status: ProductStatus


class CategoryIn(BaseModel):
    parent_id: int | None = None
    slug: str | None = Field(None, max_length=120, pattern=r"^[a-z0-9-]+$")
    name_en: str = Field(min_length=2, max_length=120)
    name_bn: str | None = Field(None, max_length=120)
    description: str | None = None
    image_url: str | None = Field(None, max_length=500)
    icon_url: str | None = Field(None, max_length=500)
    sort_order: int = 0
    is_active: bool = True
    is_featured: bool = False
    size_chart_id: int | None = None
    seo_title: str | None = Field(None, max_length=160)
    seo_description: str | None = Field(None, max_length=320)


class CategoryUpdate(BaseModel):
    parent_id: int | None = None
    slug: str | None = Field(None, max_length=120, pattern=r"^[a-z0-9-]+$")
    name_en: str | None = Field(None, min_length=2, max_length=120)
    name_bn: str | None = None
    description: str | None = None
    image_url: str | None = None
    icon_url: str | None = None
    sort_order: int | None = None
    is_active: bool | None = None
    is_featured: bool | None = None
    size_chart_id: int | None = None
    seo_title: str | None = None
    seo_description: str | None = None


class BrandIn(BaseModel):
    slug: str = Field(max_length=120, pattern=r"^[a-z0-9-]+$")
    name: str = Field(min_length=1, max_length=120)
    logo_url: str | None = Field(None, max_length=500)
    is_active: bool = True


class BrandUpdate(BaseModel):
    slug: str | None = Field(None, max_length=120, pattern=r"^[a-z0-9-]+$")
    name: str | None = Field(None, max_length=120)
    logo_url: str | None = None
    is_active: bool | None = None


class AttributeIn(BaseModel):
    code: str = Field(max_length=30, pattern=r"^[a-z_]+$")
    name_en: str = Field(max_length=60)
    name_bn: str | None = None
    display: Literal["button", "swatch"] = "button"
    sort_order: int = 0


class AttributeUpdate(BaseModel):
    name_en: str | None = None
    name_bn: str | None = None
    display: Literal["button", "swatch"] | None = None
    sort_order: int | None = None


class AttributeValueIn(BaseModel):
    value: str = Field(max_length=60)
    label_en: str = Field(max_length=60)
    label_bn: str | None = None
    color_hex: str | None = Field(None, pattern=r"^#[0-9A-Fa-f]{6}$")
    sort_order: int = 0


class SizeChartIn(BaseModel):
    name: str = Field(max_length=80)
    content: dict[str, Any]


class SizeChartUpdate(BaseModel):
    name: str | None = None
    content: dict[str, Any] | None = None


class MediaOut(BaseModel):
    url: str
