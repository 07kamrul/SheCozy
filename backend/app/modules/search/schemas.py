"""Search response schemas."""

from decimal import Decimal

from pydantic import BaseModel


class ProductSuggestion(BaseModel):
    slug: str
    name: str
    name_bn: str | None = None
    image_url: str | None = None
    price: Decimal | None = None


class CategorySuggestion(BaseModel):
    slug: str
    name: str
    name_bn: str | None = None


class SuggestOut(BaseModel):
    products: list[ProductSuggestion]
    categories: list[CategorySuggestion]


class ImageMatch(ProductSuggestion):
    score: float


class ReindexOut(BaseModel):
    queued: int
