"""Generic admin CRUD router factory for simple resources (DRY across brands, suppliers, pages…)."""

from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from types import GenericAlias
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, inspect, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.db import Base
from app.core.deps import DbSession, require_permissions
from app.core.errors import Conflict, NotFound
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.core.text import sanitize_html
from app.modules.users.models import User


@dataclass(frozen=True)
class _Resource:
    """One table and what staff may do with it. The arguments of crud_router."""

    model: type[Base]
    create_schema: type[BaseModel]
    update_schema: type[BaseModel]
    out_schema: type[BaseModel]
    tag: str
    read_perm: str
    write_perm: str
    search_fields: Sequence[str]
    order_by: Any
    html_fields: Sequence[str]
    on_change: Callable[[], Awaitable[None]] | None

    @property
    def entity(self) -> str:
        return self.model.__tablename__

    def clean(self, data: dict[str, Any]) -> dict[str, Any]:
        return {k: (sanitize_html(v) if k in self.html_fields else v) for k, v in data.items()}

    async def find(self, db: AsyncSession, item_id: int) -> Base:
        obj = await db.get(self.model, item_id)
        if obj is None:
            raise NotFound(f"{self.tag} not found")
        return obj

    async def flush(self, db: AsyncSession, conflict: str) -> None:
        try:
            await db.flush()
        except IntegrityError as exc:
            await db.rollback()
            raise Conflict(f"{self.tag} {conflict}") from exc

    async def commit(self, db: AsyncSession) -> None:
        await db.commit()
        if self.on_change is not None:
            await self.on_change()

    async def commit_and_show(self, db: AsyncSession, obj: Base) -> dict[str, Any]:
        """Answer with the row as the database has it after the commit."""
        await self.commit(db)
        await db.refresh(obj)
        return ok(self.out_schema.model_validate(obj))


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
    resource = _Resource(
        model=model,
        create_schema=create_schema,
        update_schema=update_schema,
        out_schema=out_schema,
        tag=tag,
        read_perm=read_perm,
        write_perm=write_perm,
        search_fields=search_fields,
        order_by=order_by if order_by is not None else inspect(model).primary_key[0].desc(),
        html_fields=html_fields,
        on_change=on_change,
    )
    _add_list(router, resource)
    _add_get(router, resource)
    _add_create(router, resource)
    _add_update(router, resource)
    _add_delete(router, resource)
    return router


def _envelope(data: Any) -> Any:
    """ApiResponse[data], for a type that a type checker cannot know: it exists only at runtime."""
    return ApiResponse.__class_getitem__(data)


def _with_body[**P, R](schema: type[BaseModel]) -> Callable[[Callable[P, R]], Callable[P, R]]:
    """Give FastAPI the schema of an endpoint's `body`, which exists only when the router is made."""

    def annotate(endpoint: Callable[P, R]) -> Callable[P, R]:
        endpoint.__annotations__["body"] = schema
        return endpoint

    return annotate


def _add_list(router: APIRouter, resource: _Resource) -> None:
    @router.get("", response_model=_envelope(GenericAlias(list, (resource.out_schema,))))
    async def list_items(
        db: DbSession,
        params: PageParams = Depends(),
        q: str | None = Query(None, max_length=100),
        _: User = Depends(require_permissions(resource.read_perm)),
    ) -> dict:
        stmt = select(resource.model)
        if q and resource.search_fields:
            columns = [getattr(resource.model, field) for field in resource.search_fields]
            stmt = stmt.where(or_(*[column.ilike(f"%{q}%") for column in columns]))
        total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
        page = stmt.order_by(resource.order_by).offset(params.offset).limit(params.limit)
        rows = (await db.execute(page)).scalars()
        return paged([resource.out_schema.model_validate(r) for r in rows], params, total)


def _add_get(router: APIRouter, resource: _Resource) -> None:
    @router.get("/{item_id}", response_model=_envelope(resource.out_schema))
    async def get_item(
        item_id: int, db: DbSession, _: User = Depends(require_permissions(resource.read_perm))
    ) -> dict:
        return ok(resource.out_schema.model_validate(await resource.find(db, item_id)))


def _add_create(router: APIRouter, resource: _Resource) -> None:
    @router.post("", response_model=_envelope(resource.out_schema), status_code=201)
    @_with_body(resource.create_schema)
    async def create_item(
        body: BaseModel, db: DbSession, user: User = Depends(require_permissions(resource.write_perm))
    ) -> dict:
        obj = resource.model(**resource.clean(body.model_dump()))
        db.add(obj)
        await resource.flush(db, "already exists or references missing data")
        (new_id,) = inspect(resource.model).primary_key_from_instance(obj)
        record_audit(db, user.id, "create", resource.entity, new_id, after=body.model_dump(mode="json"))
        return await resource.commit_and_show(db, obj)


def _add_update(router: APIRouter, resource: _Resource) -> None:
    @router.patch("/{item_id}", response_model=_envelope(resource.out_schema))
    @_with_body(resource.update_schema)
    async def update_item(
        item_id: int,
        body: BaseModel,
        db: DbSession,
        user: User = Depends(require_permissions(resource.write_perm)),
    ) -> dict:
        obj = await resource.find(db, item_id)
        changes = resource.clean(body.model_dump(exclude_unset=True))
        before = {k: str(getattr(obj, k)) for k in changes}
        for key, value in changes.items():
            setattr(obj, key, value)
        await resource.flush(db, "conflicts with existing data")
        after = body.model_dump(mode="json", exclude_unset=True)
        record_audit(db, user.id, "update", resource.entity, item_id, before=before, after=after)
        return await resource.commit_and_show(db, obj)


def _add_delete(router: APIRouter, resource: _Resource) -> None:
    @router.delete("/{item_id}", response_model=ApiResponse[None])
    async def delete_item(
        item_id: int, db: DbSession, user: User = Depends(require_permissions(resource.write_perm))
    ) -> dict:
        await db.delete(await resource.find(db, item_id))
        await resource.flush(db, "is in use and cannot be deleted")
        record_audit(db, user.id, "delete", resource.entity, item_id)
        await resource.commit(db)
        return ok()
