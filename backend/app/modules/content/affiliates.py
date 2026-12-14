"""Affiliate program: applications, approval with unique referral codes, and earnings stats."""

import secrets
import string
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, Conflict, NotFound
from app.modules.content.models import AffiliateApplication
from app.modules.content.schemas import (
    AffiliateApplicationOut,
    AffiliateApplyIn,
    AffiliateStats,
    MyAffiliateOut,
)
from app.modules.orders.models import Order
from app.modules.users.models import User

CODE_PREFIX = "SCAF"
CODE_LENGTH = 6
CODE_ALPHABET = string.ascii_uppercase + string.digits
MAX_CODE_ATTEMPTS = 20
DELIVERED = "delivered"
HUNDRED = Decimal("100")
CENT = Decimal("0.01")


def new_affiliate_code() -> str:
    return CODE_PREFIX + "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


async def _application_for_user(db: AsyncSession, user_id: int) -> AffiliateApplication | None:
    stmt = select(AffiliateApplication).where(AffiliateApplication.user_id == user_id)
    return (await db.execute(stmt)).scalar_one_or_none()


async def apply(db: AsyncSession, user: User, body: AffiliateApplyIn) -> AffiliateApplication:
    existing = await _application_for_user(db, user.id)
    if existing is not None and existing.status != "rejected":
        raise Conflict("You have already applied to the affiliate program", code="ALREADY_APPLIED")
    if existing is None:
        existing = AffiliateApplication(user_id=user.id, **body.model_dump())
        db.add(existing)
    else:
        existing.full_address, existing.channel_description = body.full_address, body.channel_description
        existing.status = "pending"
    await db.commit()
    await db.refresh(existing)
    return existing


async def _stats(db: AsyncSession, user_id: int, percent: Decimal) -> AffiliateStats:
    stmt = select(func.count(Order.id), func.coalesce(func.sum(Order.grand_total), 0)).where(
        Order.affiliate_user_id == user_id, Order.status == DELIVERED
    )
    count, sales = (await db.execute(stmt)).one()
    sales = Decimal(sales)
    commission = (sales * percent / HUNDRED).quantize(CENT)
    return AffiliateStats(delivered_orders=count, delivered_sales=sales, commission=commission)


async def my_affiliate(db: AsyncSession, user: User) -> MyAffiliateOut:
    application = await _application_for_user(db, user.id)
    if application is None:
        return MyAffiliateOut(status="none")
    stats = (
        await _stats(db, user.id, application.commission_percent)
        if application.status == "approved"
        else AffiliateStats()
    )
    return MyAffiliateOut(
        status=application.status,  # type: ignore[arg-type]
        affiliate_code=user.affiliate_code if application.status == "approved" else None,
        commission_percent=application.commission_percent,
        stats=stats,
    )


def _out(application: AffiliateApplication, user: User | None) -> AffiliateApplicationOut:
    return AffiliateApplicationOut.model_validate(application).model_copy(
        update={
            "full_name": user.full_name if user else None,
            "affiliate_code": user.affiliate_code if user else None,
        }
    )


async def list_applications(
    db: AsyncSession, status: str | None, offset: int, limit: int
) -> tuple[list[AffiliateApplicationOut], int]:
    stmt = select(AffiliateApplication, User).join(User, User.id == AffiliateApplication.user_id)
    if status:
        stmt = stmt.where(AffiliateApplication.status == status)
    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = await db.execute(stmt.order_by(AffiliateApplication.id.desc()).offset(offset).limit(limit))
    return [_out(app, user) for app, user in rows.all()], total


async def _unique_code(db: AsyncSession) -> str:
    for _ in range(MAX_CODE_ATTEMPTS):
        code = new_affiliate_code()
        taken = (await db.execute(select(User.id).where(User.affiliate_code == code))).first()
        if taken is None:
            return code
    raise AppError("Could not generate a unique affiliate code. Please retry.", code="CODE_GENERATION_FAILED")


async def _load(db: AsyncSession, application_id: int) -> tuple[AffiliateApplication, User]:
    application = await db.get(AffiliateApplication, application_id)
    if application is None:
        raise NotFound("Affiliate application not found")
    user = await db.get(User, application.user_id)
    if user is None:
        raise NotFound("Applicant account no longer exists")
    return application, user


async def approve(
    db: AsyncSession, application_id: int, commission_percent: Decimal | None, actor_id: int
) -> AffiliateApplicationOut:
    application, user = await _load(db, application_id)
    if application.status == "approved":
        raise Conflict("Application is already approved")
    if commission_percent is not None:
        application.commission_percent = commission_percent
    application.status = "approved"
    if not user.affiliate_code:
        user.affiliate_code = await _unique_code(db)
    record_audit(
        db,
        actor_id,
        "affiliate.approve",
        "affiliate_applications",
        application_id,
        after={
            "affiliate_code": user.affiliate_code,
            "commission_percent": str(application.commission_percent),
        },
    )
    await db.commit()
    await db.refresh(application)
    return _out(application, user)


async def reject(db: AsyncSession, application_id: int, actor_id: int) -> AffiliateApplicationOut:
    application, user = await _load(db, application_id)
    before = {"status": application.status}
    application.status = "rejected"
    record_audit(
        db,
        actor_id,
        "affiliate.reject",
        "affiliate_applications",
        application_id,
        before=before,
        after={"status": "rejected"},
    )
    await db.commit()
    await db.refresh(application)
    return _out(application, user)
