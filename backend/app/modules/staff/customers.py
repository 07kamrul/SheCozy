"""Customer administration: search with order stats, profile, and block/unblock."""

from decimal import Decimal

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import NotFound
from app.core.security import mask_phone
from app.modules.orders.models import Order
from app.modules.staff.schemas import CustomerDetail, CustomerOut, OrderSummary
from app.modules.staff.service import is_super_admin
from app.modules.users.models import User

CUSTOMER = "customer"
DELIVERED = "delivered"
REFUSED_STATUSES = ("returned", "delivery_failed")
RECENT_ORDERS_LIMIT = 10
VIEW_PHONE_PERMISSION = "customers.view_phone"


def can_view_phone(staff: User) -> bool:
    return is_super_admin(staff) or VIEW_PHONE_PERMISSION in staff.permission_codes


def _phone_for(staff: User, phone: str | None) -> str | None:
    if phone is None or can_view_phone(staff):
        return phone
    return mask_phone(phone)


def _order_match() -> ColumnElement[bool]:
    """Orders belong to a customer by account link or by the phone they ordered with (guest checkout)."""
    return or_(Order.user_id == User.id, Order.phone == User.phone)


async def _stats_for(db: AsyncSession, user_ids: list[int]) -> dict[int, dict[str, object]]:
    if not user_ids:
        return {}
    stmt = (
        select(
            User.id,
            func.count(Order.id),
            func.coalesce(func.sum(Order.grand_total).filter(Order.status == DELIVERED), 0),
            func.max(Order.created_at),
            func.count(Order.id).filter(Order.status == DELIVERED),
            func.count(Order.id).filter(Order.status.in_(REFUSED_STATUSES)),
        )
        .join(Order, _order_match())
        .where(User.id.in_(user_ids))
        .group_by(User.id)
    )
    keys = ("orders_count", "total_spent", "last_order_at", "delivered_count", "refused_count")
    return {row[0]: dict(zip(keys, row[1:], strict=True)) for row in (await db.execute(stmt)).all()}


def _customer_out(user: User, stats: dict[str, object], staff: User) -> CustomerOut:
    return CustomerOut(
        id=user.id,
        full_name=user.full_name,
        phone=_phone_for(staff, user.phone),
        email=user.email,
        status=user.status,
        created_at=user.created_at,
        **{**stats, "total_spent": Decimal(str(stats.get("total_spent", 0)))},  # type: ignore[arg-type]
    )


async def search_customers(
    db: AsyncSession, staff: User, q: str | None, status: str | None, offset: int, limit: int
) -> tuple[list[CustomerOut], int]:
    stmt = select(User).where(User.kind == CUSTOMER)
    if q:
        like = f"%{q.strip()}%"
        digits = "".join(ch for ch in q if ch.isdigit())
        conditions: list[ColumnElement[bool]] = [User.full_name.ilike(like), User.email.ilike(like)]
        if len(digits) >= 3:
            conditions.append(User.phone.contains(digits.lstrip("0") or digits))
        stmt = stmt.where(or_(*conditions))
    if status:
        stmt = stmt.where(User.status == status)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    users = list(
        (await db.execute(stmt.order_by(User.id.desc()).offset(offset).limit(limit))).scalars().all()
    )
    stats = await _stats_for(db, [u.id for u in users])
    return [_customer_out(u, stats.get(u.id, {}), staff) for u in users], total


async def _get_customer(db: AsyncSession, customer_id: int) -> User:
    user = await db.get(User, customer_id)
    if user is None or user.kind != CUSTOMER:
        raise NotFound("Customer not found")
    return user


async def customer_detail(db: AsyncSession, staff: User, customer_id: int) -> CustomerDetail:
    user = await _get_customer(db, customer_id)
    stats = (await _stats_for(db, [user.id])).get(user.id, {})
    recent_stmt = (
        select(Order)
        .join(User, _order_match())
        .where(User.id == user.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(RECENT_ORDERS_LIMIT)
    )
    orders = (await db.execute(recent_stmt)).scalars().all()
    base = _customer_out(user, stats, staff)
    return CustomerDetail(
        **base.model_dump(),
        locale=user.locale,
        marketing_opt_in=user.marketing_opt_in,
        is_phone_verified=user.is_phone_verified,
        last_login_at=user.last_login_at,
        recent_orders=[OrderSummary.model_validate(o) for o in orders],
    )


async def set_customer_status(
    db: AsyncSession, staff: User, customer_id: int, status: str, note: str | None
) -> CustomerDetail:
    user = await _get_customer(db, customer_id)
    before = {"status": user.status}
    user.status = status
    record_audit(
        db,
        staff.id,
        "customer.status",
        "users",
        customer_id,
        before=before,
        after={"status": status},
        note=note,
    )
    await db.commit()
    return await customer_detail(db, staff, customer_id)
