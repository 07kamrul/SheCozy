"""Admin endpoints: permissions, roles, staff users, customers, blocklist and audit logs."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query

from app.core.crud import crud_router
from app.core.deps import DbSession, require_permissions
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.modules.orders.models import CustomerBlocklist
from app.modules.staff import customers, service
from app.modules.staff.schemas import (
    AuditLogOut,
    BlocklistCreate,
    BlocklistOut,
    BlocklistUpdate,
    CustomerDetail,
    CustomerOut,
    CustomerStatusIn,
    RoleCreate,
    RoleOut,
    RoleUpdate,
    StaffCreate,
    StaffOut,
    StaffUpdate,
)
from app.modules.users.models import User
from app.modules.users.permissions import PERMISSIONS

router = APIRouter(prefix="/admin", tags=["admin-staff"])
_users_read = require_permissions("users.read")
_users_write = require_permissions("users.write")


# --- Permissions & roles ---
@router.get("/permissions", response_model=ApiResponse[list[str]])
async def list_permissions(_: User = Depends(_users_read)) -> dict:
    return ok(list(PERMISSIONS))


@router.get("/roles", response_model=ApiResponse[list[RoleOut]])
async def list_roles(db: DbSession, _: User = Depends(_users_read)) -> dict:
    return ok([service.role_out(r) for r in await service.list_roles(db)])


@router.get("/roles/{role_id}", response_model=ApiResponse[RoleOut])
async def get_role(role_id: int, db: DbSession, _: User = Depends(_users_read)) -> dict:
    return ok(service.role_out(await service.get_role(db, role_id)))


@router.post("/roles", response_model=ApiResponse[RoleOut], status_code=201)
async def create_role(body: RoleCreate, db: DbSession, user: User = Depends(_users_write)) -> dict:
    return ok(service.role_out(await service.create_role(db, body, user.id)))


@router.patch("/roles/{role_id}", response_model=ApiResponse[RoleOut])
async def update_role(
    role_id: int, body: RoleUpdate, db: DbSession, user: User = Depends(_users_write)
) -> dict:
    return ok(service.role_out(await service.update_role(db, role_id, body, user.id)))


@router.delete("/roles/{role_id}", response_model=ApiResponse[None])
async def delete_role(role_id: int, db: DbSession, user: User = Depends(_users_write)) -> dict:
    await service.delete_role(db, role_id, user.id)
    return ok()


# --- Staff users ---
@router.get("/users", response_model=ApiResponse[list[StaffOut]])
async def list_staff(
    db: DbSession,
    params: PageParams = Depends(),
    q: str | None = Query(None, max_length=100),
    status: Literal["active", "blocked", "deleted"] | None = None,
    _: User = Depends(_users_read),
) -> dict:
    rows, total = await service.list_staff(db, q, status, params.offset, params.limit)
    return paged([service.staff_out(u) for u in rows], params, total)


@router.get("/users/{user_id}", response_model=ApiResponse[StaffOut])
async def get_staff(user_id: int, db: DbSession, _: User = Depends(_users_read)) -> dict:
    return ok(service.staff_out(await service.get_staff(db, user_id)))


@router.post("/users", response_model=ApiResponse[StaffOut], status_code=201)
async def create_staff(body: StaffCreate, db: DbSession, user: User = Depends(_users_write)) -> dict:
    return ok(service.staff_out(await service.create_staff(db, body, user)))


@router.patch("/users/{user_id}", response_model=ApiResponse[StaffOut])
async def update_staff(
    user_id: int, body: StaffUpdate, db: DbSession, user: User = Depends(_users_write)
) -> dict:
    return ok(service.staff_out(await service.update_staff(db, user_id, body, user)))


@router.delete("/users/{user_id}", response_model=ApiResponse[None])
async def delete_staff(user_id: int, db: DbSession, user: User = Depends(_users_write)) -> dict:
    await service.deactivate_staff(db, user_id, user)
    return ok()


# --- Customers ---
@router.get("/customers", response_model=ApiResponse[list[CustomerOut]])
async def list_customers(
    db: DbSession,
    params: PageParams = Depends(),
    q: str | None = Query(None, max_length=100),
    status: Literal["active", "blocked", "deleted"] | None = None,
    staff: User = Depends(require_permissions("customers.read")),
) -> dict:
    rows, total = await customers.search_customers(db, staff, q, status, params.offset, params.limit)
    return paged(rows, params, total)


@router.get("/customers/{customer_id}", response_model=ApiResponse[CustomerDetail])
async def get_customer(
    customer_id: int, db: DbSession, staff: User = Depends(require_permissions("customers.read"))
) -> dict:
    return ok(await customers.customer_detail(db, staff, customer_id))


@router.patch("/customers/{customer_id}", response_model=ApiResponse[CustomerDetail])
async def update_customer_status(
    customer_id: int,
    body: CustomerStatusIn,
    db: DbSession,
    staff: User = Depends(require_permissions("customers.write")),
) -> dict:
    return ok(await customers.set_customer_status(db, staff, customer_id, body.status, body.note))


# --- Audit ---
@router.get("/audit-logs", response_model=ApiResponse[list[AuditLogOut]])
async def list_audit_logs(
    db: DbSession,
    params: PageParams = Depends(),
    entity_type: str | None = Query(None, max_length=40),
    entity_id: str | None = Query(None, max_length=40),
    actor_id: int | None = Query(None, ge=1),
    action: str | None = Query(None, max_length=80),
    date_from: date | None = None,
    date_to: date | None = None,
    _: User = Depends(require_permissions("audit.read")),
) -> dict:
    filters = {"entity_type": entity_type, "entity_id": entity_id, "actor_id": actor_id, "action": action}
    rows, total = await service.list_audit_logs(
        db, filters, params.offset, params.limit, date_from=date_from, date_to=date_to
    )
    return paged([AuditLogOut.model_validate(r) for r in rows], params, total)


blocklist_router = crud_router(
    model=CustomerBlocklist,
    create_schema=BlocklistCreate,
    update_schema=BlocklistUpdate,
    out_schema=BlocklistOut,
    prefix="/admin/blocklist",
    tag="Blocklist entry",
    read_perm="orders.risk",
    write_perm="orders.risk",
    search_fields=("phone", "reason"),
)

routers: tuple[APIRouter, ...] = (router, blocklist_router)
