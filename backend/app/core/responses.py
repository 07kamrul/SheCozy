"""Consistent response envelope and pagination helpers."""

from typing import Any, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field

T = TypeVar("T")


class ErrorBody(BaseModel):
    code: str
    message: str
    details: Any = None


class PageMeta(BaseModel):
    page: int
    limit: int
    total: int
    facets: dict[str, Any] | None = None


class ApiResponse(BaseModel, Generic[T]):
    success: bool = True
    data: T | None = None
    error: ErrorBody | None = None
    meta: PageMeta | None = None


class Schema(BaseModel):
    """Base for response schemas built from ORM objects."""

    model_config = ConfigDict(from_attributes=True)


class PageParams(BaseModel):
    page: int = Field(1, ge=1)
    limit: int = Field(24, ge=1, le=100)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.limit


def ok(data: Any = None, meta: PageMeta | None = None) -> dict[str, Any]:
    return {"success": True, "data": data, "error": None, "meta": meta}


def paged(items: Any, params: PageParams, total: int, facets: dict[str, Any] | None = None) -> dict[str, Any]:
    return ok(items, PageMeta(page=params.page, limit=params.limit, total=total, facets=facets))
