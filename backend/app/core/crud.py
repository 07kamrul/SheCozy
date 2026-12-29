"""Generic admin CRUD router factory for simple resources (DRY across brands, suppliers, pages…)."""

from collections.abc import Awaitable, Callable, Sequence
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.db import Base
from app.core.deps import DbSession, require_permissions
from app.core.errors import Conflict, NotFound
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.core.text import sanitize_html
from app.modules.users.models import User


def _clean(data: dict[str, Any], html_fields: Sequence[str]) -> dict[str, Any]:
    return {k: (sanitize_html(v) if k in html_fields else v) for k, v in data.items()}


def crud_router(
    *,
    model: type[Base],
    create_schema: type[BaseModel],
    update_schema: type[BaseModel],
    out_schema: type[BaseModel],
    prefix: str,
    tag: str,
    read_perm: str,
    write_perm: str,
    search_fields: Sequence[str] = (),
    order_by: Any = None,
    html_fields: Sequence[str] = (),
    on_change: Callable[[], Awaitable[None]] | None = None,
) -> APIRouter:
    """`on_change` runs after each committed create, update or delete (e.g. to clear a cache)."""
    router = APIRouter(prefix=prefix, tags=[tag])
    entity = model.__tablename__

    async def _commit(db: AsyncSession) -> None:
        await db.commit()
        if on_change is not None:
            await on_change()

    default_order = order_by if order_by is not None else model.id.desc()  # type: ignore[attr-defined]

    @router.get("", response_model=ApiResponse[list[out_schema]])  # type: ignore[valid-type]
    async def list_items(
        db: DbSession,
        params: PageParams = Depends(),
        q: str | None = Query(None, max_length=100),
        _: User = Depends(require_permissions(read_perm)),
    ) -> dict:
        stmt = select(model)
        if q and search_fields:
            stmt = stmt.where(or_(*[getattr(model, f).ilike(f"%{q}%") for f in search_fields]))
        total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
        rows = (
            await db.execute(stmt.order_by(default_order).offset(params.offset).limit(params.limit))
        ).scalars()
        return paged([out_schema.model_validate(r) for r in rows], params, total)

    @router.get("/{item_id}", response_model=ApiResponse[out_schema])  # type: ignore[valid-type]
    async def get_item(
        item_id: int, db: DbSession, _: User = Depends(require_permissions(read_perm))
    ) -> dict:
        obj = await db.get(model, item_id)
        if obj is None:
            raise NotFound(f"{tag} not found")
        return ok(out_schema.model_validate(obj))

    @router.post("", response_model=ApiResponse[out_schema], status_code=201)  # type: ignore[valid-type]
    async def create_item(
        body: create_schema, db: DbSession, user: User = Depends(require_permissions(write_perm))  # type: ignore[valid-type]
    ) -> dict:
        data = _clean(body.model_dump(), html_fields)
        obj = model(**data)
        db.add(obj)
        try:
            await db.flush()
        except IntegrityError as exc:
            await db.rollback()
            raise Conflict(f"{tag} already exists or references missing data") from exc
        record_audit(db, user.id, "create", entity, obj.id, after=body.model_dump(mode="json"))  # type: ignore[attr-defined]
        await _commit(db)
        await db.refresh(obj)
        return ok(out_schema.model_validate(obj))

    @router.patch("/{item_id}", response_model=ApiResponse[out_schema])  # type: ignore[valid-type]
    async def update_item(
        item_id: int,
        body: update_schema,  # type: ignore[valid-type]
        db: DbSession,
        user: User = Depends(require_permissions(write_perm)),
    ) -> dict:
        obj = await db.get(model, item_id)
        if obj is None:
            raise NotFound(f"{tag} not found")
        changes = _clean(body.model_dump(exclude_unset=True), html_fields)
        before = {k: str(getattr(obj, k)) for k in changes}
        for key, value in changes.items():
            setattr(obj, key, value)
        try:
            await db.flush()
        except IntegrityError as exc:
            await db.rollback()
            raise Conflict(f"{tag} conflicts with existing data") from exc
        record_audit(db, user.id, "update", entity, item_id, before=before,
                     after=body.model_dump(mode="json", exclude_unset=True))
        await _commit(db)
        await db.refresh(obj)
        return ok(out_schema.model_validate(obj))

    @router.delete("/{item_id}", response_model=ApiResponse[None])
    async def delete_item(
        item_id: int, db: DbSession, user: User = Depends(require_permissions(write_perm))
    ) -> dict:
        obj = await db.get(model, item_id)
        if obj is None:
            raise NotFound(f"{tag} not found")
        await db.delete(obj)
        try:
            await db.flush()
        except IntegrityError as exc:
            await db.rollback()
            raise Conflict(f"{tag} is in use and cannot be deleted") from exc
        record_audit(db, user.id, "delete", entity, item_id)
        await _commit(db)
        return ok()

    return router
