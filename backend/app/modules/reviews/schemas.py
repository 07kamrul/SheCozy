"""Schemas for product reviews and product Q&A."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.core.responses import Schema

ModerationStatus = Literal["pending", "published", "rejected"]
MAX_REVIEW_IMAGES = 5


class ReviewOut(Schema):
    id: int
    rating: int
    title: str | None
    body: str | None
    image_urls: list[str]
    is_verified_purchase: bool
    reply: str | None
    author_name: str = "Customer"
    created_at: datetime | None = None


class MyReviewOut(ReviewOut):
    status: str
    order_item_id: int | None


class AdminReviewOut(MyReviewOut):
    product_id: int
    product_name: str | None = None
    user_id: int
    updated_at: datetime | None = None


class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: str | None = Field(None, max_length=120)
    body: str | None = Field(None, max_length=3000)
    image_urls: list[str] = Field(default_factory=list, max_length=MAX_REVIEW_IMAGES)
    order_item_id: int | None = Field(None, ge=1)

    @field_validator("image_urls")
    @classmethod
    def _https_urls(cls, urls: list[str]) -> list[str]:
        for url in urls:
            if len(url) > 500 or not url.startswith(("https://", "http://")):
                raise ValueError("Image URLs must be http(s) links up to 500 characters")
        return urls


class ReviewModerate(BaseModel):
    status: ModerationStatus | None = None
    reply: str | None = Field(None, max_length=2000)


class QuestionOut(Schema):
    id: int
    question: str
    answer: str | None
    author_name: str = "Customer"
    created_at: datetime | None = None


class AdminQuestionOut(QuestionOut):
    product_id: int
    product_name: str | None = None
    user_id: int | None
    guest_name: str | None
    status: str


class QuestionCreate(BaseModel):
    question: str = Field(min_length=5, max_length=1000)
    guest_name: str | None = Field(None, min_length=2, max_length=80)


class QuestionModerate(BaseModel):
    answer: str | None = Field(None, min_length=1, max_length=2000)
    status: ModerationStatus | None = None
