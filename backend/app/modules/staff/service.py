"""RBAC administration: roles, staff accounts, audit log queries and default role seeding."""

from collections.abc import Iterable, Mapping
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, Conflict, Forbidden, NotFound
from app.core.security import hash_password
from app.modules.staff.schemas import (
    RoleCreate,
    RoleOut,
    RoleRef,
    RoleUpdate,
    StaffCreate,
    StaffOut,
    StaffUpdate,
)
from app.modules.users.models import AuditLog, Permission, Role, User, user_roles
from app.modules.users.permissions import DEFAULT_ROLES, PERMISSIONS

SUPER_ADMIN = "super_admin"
STAFF = "staff"


def is_super_admin(user: User) -> bool:
    return any(r.name == SUPER_ADMIN for r in user.roles)


def role_out(role: Role) -> RoleOut:
    return RoleOut(
        id=role.id,
        name=role.name,
        description=role.description,
        permissions=sorted(p.code for p in role.permissions),
        is_protected=role.name == SUPER_ADMIN,
    )


def staff_out(user: User) -> StaffOut:
    return StaffOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        status=user.status,
        roles=[RoleRef(id=r.id, name=r.name) for r in user.roles],
        permissions=user.permission_codes,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


async def ensure_permissions(db: AsyncSession, codes: Iterable[str]) -> list[Permission]:
    wanted = sorted(set(codes))
    if not wanted:
        return []
    existing = {
        p.code: p for p in (await db.execute(select(Permission).where(Permission.code.in_(wanted)))).scalars()
    }
    created = [Permission(code=c) for c in wanted if c not in existing]
    db.add_all(created)
    if created:
        await db.flush()
    return [*existing.values(), *created]


# --- Roles ---
async def list_roles(db: AsyncSession) -> list[Role]:
    return list((await db.execute(select(Role).order_by(Role.id))).scalars().all())


async def get_role(db: AsyncSession, role_id: int) -> Role:
    role = await db.get(Role, role_id)
    if role is None:
        raise NotFound("Role not found")
    return role


def _guard_protected(role: Role) -> None:
    if role.name == SUPER_ADMIN:
        raise Forbidden("The super_admin role cannot be changed or deleted", code="ROLE_PROTECTED")


async def _flush_role(db: AsyncSession) -> None:
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise Conflict("A role with this name already exists") from exc


async def create_role(db: AsyncSession, body: RoleCreate, actor_id: int) -> Role:
    if body.name == SUPER_ADMIN:
        raise Forbidden("The super_admin role is reserved", code="ROLE_PROTECTED")
    role = Role(
        name=body.name,
        description=body.description,
        permissions=await ensure_permissions(db, body.permissions),
    )
    db.add(role)
    await _flush_role(db)
    record_audit(db, actor_id, "create", "roles", role.id, after=body.model_dump())
    await db.commit()
    return role


async def update_role(db: AsyncSession, role_id: int, body: RoleUpdate, actor_id: int) -> Role:
    role = await get_role(db, role_id)
    _guard_protected(role)
    if body.name == SUPER_ADMIN:
        raise Forbidden("The super_admin role is reserved", code="ROLE_PROTECTED")
    before = role_out(role).model_dump(include={"name", "description", "permissions"})
    changes = body.model_dump(exclude_unset=True)
    if "name" in changes and body.name:
        role.name = body.name
    if "description" in changes:
        role.description = body.description
    if body.permissions is not None:
        role.permissions = await ensure_permissions(db, body.permissions)
    await _flush_role(db)
    record_audit(db, actor_id, "update", "roles", role_id, before=before, after=changes)
    await db.commit()
    return role


async def delete_role(db: AsyncSession, role_id: int, actor_id: int) -> None:
    role = await get_role(db, role_id)
    _guard_protected(role)
    in_use = (await db.execute(select(func.count()).where(user_roles.c.role_id == role_id))).scalar_one()
    if in_use:
        raise Conflict("This role is assigned to staff members. Reassign them first.", code="ROLE_IN_USE")
    await db.delete(role)
    record_audit(db, actor_id, "delete", "roles", role_id, before={"name": role.name})
    await db.commit()


# --- Staff users ---
async def list_staff(
    db: AsyncSession, q: str | None, status: str | None, offset: int, limit: int
) -> tuple[list[User], int]:
    stmt = select(User).where(User.kind == STAFF)
    if q:
        stmt = stmt.where(or_(User.full_name.ilike(f"%{q}%"), User.email.ilike(f"%{q}%")))
    if status:
        stmt = stmt.where(User.status == status)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = await db.execute(stmt.order_by(User.id.desc()).offset(offset).limit(limit))
    return list(rows.scalars().all()), total


async def get_staff(db: AsyncSession, user_id: int) -> User:
    user = await db.get(User, user_id)
    if user is None or user.kind != STAFF or user.status == "deleted":
        raise NotFound("Staff member not found")
    return user


async def _roles_by_ids(db: AsyncSession, role_ids: list[int], actor: User) -> list[Role]:
    ids = sorted(set(role_ids))
    roles = list((await db.execute(select(Role).where(Role.id.in_(ids)))).scalars().all()) if ids else []
    if len(roles) != len(ids):
        raise AppError("One or more roles do not exist", code="INVALID_ROLE")
    if any(r.name == SUPER_ADMIN for r in roles) and not is_super_admin(actor):
        raise Forbidden("Only a super admin can grant the super_admin role", code="ROLE_PROTECTED")
    return roles


def _guard_target(actor: User, target: User) -> None:
    if is_super_admin(target) and not is_super_admin(actor):
        raise Forbidden("Only a super admin can modify another super admin", code="ROLE_PROTECTED")


async def create_staff(db: AsyncSession, body: StaffCreate, actor: User) -> User:
    taken = (await db.execute(select(User.id).where(User.email == body.email))).first()
    if taken is not None:
        raise Conflict("An account with this email already exists", code="EMAIL_TAKEN")
    user = User(
        kind=STAFF,
        email=body.email,
        full_name=body.full_name,
        status=body.status,
        password_hash=hash_password(body.password),
        roles=await _roles_by_ids(db, body.role_ids, actor),
    )
    db.add(user)
    await db.flush()
    record_audit(
        db,
        actor.id,
        "create",
        "staff_users",
        user.id,
        after=body.model_dump(exclude={"password"}, mode="json"),
    )
    await db.commit()
    return user


async def update_staff(db: AsyncSession, user_id: int, body: StaffUpdate, actor: User) -> User:
    user = await get_staff(db, user_id)
    _guard_target(actor, user)
    if user.id == actor.id and (body.status not in (None, "active") or body.role_ids is not None):
        raise Forbidden("You cannot change your own status or roles", code="SELF_CHANGE_FORBIDDEN")
    changes = body.model_dump(exclude_unset=True, exclude={"password"})
    if body.full_name is not None:
        user.full_name = body.full_name
    if body.status is not None:
        user.status = body.status
    if body.password is not None:
        user.password_hash = hash_password(body.password)
    if body.role_ids is not None:
        user.roles = await _roles_by_ids(db, body.role_ids, actor)
    record_audit(
        db,
        actor.id,
        "update",
        "staff_users",
        user_id,
        after={**changes, "password_changed": body.password is not None},
    )
    await db.commit()
    return user


async def deactivate_staff(db: AsyncSession, user_id: int, actor: User) -> None:
    user = await get_staff(db, user_id)
    _guard_target(actor, user)
    if user.id == actor.id:
        raise Forbidden("You cannot delete your own account", code="SELF_CHANGE_FORBIDDEN")
    user.status = "deleted"
    user.roles = []
    record_audit(db, actor.id, "delete", "staff_users", user_id)
    await db.commit()


# --- Audit ---
async def list_audit_logs(
    db: AsyncSession,
    filters: Mapping[str, object],
    offset: int,
    limit: int,
    date_from: date | None = None,
    date_to: date | None = None,
) -> tuple[list[AuditLog], int]:
    stmt = select(AuditLog)
    for column, value in filters.items():
        if value is not None:
            stmt = stmt.where(getattr(AuditLog, column) == value)
    if date_from is not None:
        stmt = stmt.where(
            AuditLog.created_at >= datetime(date_from.year, date_from.month, date_from.day, tzinfo=UTC)
        )
    if date_to is not None:
        next_day = date_to + timedelta(days=1)
        stmt = stmt.where(
            AuditLog.created_at < datetime(next_day.year, next_day.month, next_day.day, tzinfo=UTC)
        )
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = await db.execute(stmt.order_by(AuditLog.id.desc()).offset(offset).limit(limit))
    return list(rows.scalars().all()), total


# --- Seeding ---
async def seed_roles(db: AsyncSession) -> None:
    """Idempotently create every permission and the default roles (adds missing grants, keeps custom ones)."""
    permissions = {p.code: p for p in await ensure_permissions(db, PERMISSIONS)}
    roles = {
        r.name: r for r in (await db.execute(select(Role).where(Role.name.in_(DEFAULT_ROLES)))).scalars()
    }
    for name, codes in DEFAULT_ROLES.items():
        role = roles.get(name)
        if role is None:
            role = Role(name=name, description=name.replace("_", " ").title(), permissions=[])
            db.add(role)
        current = {p.code for p in role.permissions}
        role.permissions = [*role.permissions, *(permissions[c] for c in sorted(codes - current))]
    await db.commit()
