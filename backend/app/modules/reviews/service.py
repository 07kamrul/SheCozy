"""Reviews (verified purchase only) and product Q&A with moderation."""

from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from sqlalchemy import SelectBase, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.errors import AppError, Conflict, Forbidden, NotFound
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.models import Product, ProductQuestion, Review
from app.modules.orders.models import Order, OrderItem
from app.modules.reviews.schemas import (
    AdminQuestionOut,
    AdminReviewOut,
    MyReviewOut,
    QuestionCreate,
    QuestionModerate,
    QuestionOut,
    ReviewCreate,
    ReviewModerate,
    ReviewOut,
)
from app.modules.users.models import User

PUBLISHED = "published"
DELIVERED = "delivered"
RATING_STEP = Decimal("0.1")
ANONYMOUS = "Customer"


def display_name(full_name: str | None) -> str:
    """Privacy-friendly public name: first name + initial of the last name ("Nusrat J.")."""
    parts = (full_name or "").split()
    if not parts:
        return ANONYMOUS
    return parts[0] if len(parts) == 1 else f"{parts[0]} {parts[-1][0].upper()}."


async def get_active_product(db: AsyncSession, slug: str) -> Product:
    stmt = select(Product).where(
        Product.slug == slug, Product.status == "active", Product.deleted_at.is_(None)
    )
    product = (await db.execute(stmt)).scalar_one_or_none()
    if product is None:
        raise NotFound("Product not found")
    return product


async def _count(db: AsyncSession, stmt: SelectBase) -> int:
    return (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()


# --- Public reviews ---
async def rating_facets(db: AsyncSession, product_id: int) -> dict[str, Any]:
    stmt = (
        select(Review.rating, func.count())
        .where(Review.product_id == product_id, Review.status == PUBLISHED)
        .group_by(Review.rating)
    )
    counts = {str(r): 0 for r in range(1, 6)}
    counts.update({str(rating): n for rating, n in (await db.execute(stmt)).all()})
    total = sum(counts.values())
    weighted = sum(int(k) * v for k, v in counts.items())
    avg = (Decimal(weighted) / total).quantize(RATING_STEP, ROUND_HALF_UP) if total else Decimal("0")
    return {**counts, "avg": float(avg), "total": total}


async def list_published_reviews(
    db: AsyncSession, slug: str, offset: int, limit: int
) -> tuple[list[ReviewOut], int, dict[str, Any]]:
    product = await get_active_product(db, slug)
    base = (
        select(Review, User.full_name)
        .join(User, User.id == Review.user_id)
        .where(Review.product_id == product.id, Review.status == PUBLISHED)
    )
    total = await _count(db, base)
    rows = await db.execute(
        base.order_by(Review.created_at.desc(), Review.id.desc()).offset(offset).limit(limit)
    )
    items = [
        ReviewOut.model_validate(review).model_copy(update={"author_name": display_name(name)})
        for review, name in rows.all()
    ]
    return items, total, await rating_facets(db, product.id)


async def _delivered_item_ids(db: AsyncSession, user_id: int, product_id: int) -> list[int]:
    stmt = (
        select(OrderItem.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.user_id == user_id, Order.status == DELIVERED, OrderItem.product_id == product_id)
        .order_by(OrderItem.id)
    )
    return list((await db.execute(stmt)).scalars().all())


async def _pick_order_item(db: AsyncSession, user_id: int, product_id: int, requested: int | None) -> int:
    delivered = await _delivered_item_ids(db, user_id, product_id)
    if not delivered or (requested is not None and requested not in delivered):
        raise Forbidden(
            "You can review this product after it has been delivered to you", code="NOT_VERIFIED_PURCHASE"
        )
    reviewed_stmt = select(Review.order_item_id).where(Review.order_item_id.in_(delivered))
    reviewed = set((await db.execute(reviewed_stmt)).scalars().all())
    candidates = [requested] if requested is not None else delivered
    available = [item_id for item_id in candidates if item_id not in reviewed]
    if not available:
        raise Conflict("You have already reviewed this purchase", code="ALREADY_REVIEWED")
    return available[0]


async def create_review(db: AsyncSession, user: User, slug: str, body: ReviewCreate) -> MyReviewOut:
    product = await get_active_product(db, slug)
    order_item_id = await _pick_order_item(db, user.id, product.id, body.order_item_id)
    review = Review(
        product_id=product.id,
        user_id=user.id,
        order_item_id=order_item_id,
        rating=body.rating,
        title=body.title,
        body=body.body,
        image_urls=body.image_urls,
        status="pending",
        is_verified_purchase=True,
    )
    db.add(review)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise Conflict("You have already reviewed this purchase", code="ALREADY_REVIEWED") from exc
    await db.refresh(review)
    return MyReviewOut.model_validate(review).model_copy(update={"author_name": display_name(user.full_name)})


# --- Public questions ---
async def list_published_questions(
    db: AsyncSession, slug: str, offset: int, limit: int
) -> tuple[list[QuestionOut], int]:
    product = await get_active_product(db, slug)
    base = (
        select(ProductQuestion, User.full_name)
        .outerjoin(User, User.id == ProductQuestion.user_id)
        .where(ProductQuestion.product_id == product.id, ProductQuestion.status == PUBLISHED)
    )
    total = await _count(db, base)
    rows = await db.execute(base.order_by(ProductQuestion.id.desc()).offset(offset).limit(limit))
    return [
        QuestionOut.model_validate(q).model_copy(update={"author_name": display_name(name or q.guest_name)})
        for q, name in rows.all()
    ], total


async def ask_question(db: AsyncSession, user: User | None, slug: str, body: QuestionCreate) -> QuestionOut:
    if user is None and not body.guest_name:
        raise AppError("Please enter your name to ask a question", code="NAME_REQUIRED")
    product = await get_active_product(db, slug)
    question = ProductQuestion(
        product_id=product.id,
        user_id=user.id if user else None,
        guest_name=None if user else body.guest_name,
        question=body.question.strip(),
        status="pending",
    )
    db.add(question)
    await db.commit()
    await db.refresh(question)
    name = user.full_name if user else body.guest_name
    return QuestionOut.model_validate(question).model_copy(update={"author_name": display_name(name)})


# --- Admin moderation ---
async def recompute_product_rating(db: AsyncSession, product_id: int) -> None:
    stmt = select(func.avg(Review.rating), func.count(Review.id)).where(
        Review.product_id == product_id, Review.status == PUBLISHED
    )
    avg, count = (await db.execute(stmt)).one()
    rating = Decimal(avg or 0).quantize(RATING_STEP, ROUND_HALF_UP)
    await db.execute(
        update(Product).where(Product.id == product_id).values(avg_rating=rating, review_count=count)
    )


async def admin_list_reviews(
    db: AsyncSession, status: str | None, rating: int | None, offset: int, limit: int
) -> tuple[list[AdminReviewOut], int]:
    stmt = (
        select(Review, User.full_name, Product.name_en)
        .join(User, User.id == Review.user_id)
        .join(Product, Product.id == Review.product_id)
    )
    if status:
        stmt = stmt.where(Review.status == status)
    if rating:
        stmt = stmt.where(Review.rating == rating)
    total = await _count(db, stmt)
    rows = await db.execute(stmt.order_by(Review.id.desc()).offset(offset).limit(limit))
    return [_admin_review(r, name, product) for r, name, product in rows.all()], total


def _admin_review(review: Review, author: str | None, product_name: str | None) -> AdminReviewOut:
    return AdminReviewOut.model_validate(review).model_copy(
        update={"author_name": author or ANONYMOUS, "product_name": product_name}
    )


async def moderate_review(
    db: AsyncSession, review_id: int, body: ReviewModerate, actor_id: int
) -> AdminReviewOut:
    review = await db.get(Review, review_id)
    if review is None:
        raise NotFound("Review not found")
    changes = body.model_dump(exclude_unset=True)
    before = {k: getattr(review, k) for k in changes}
    was_published = review.status == PUBLISHED
    for key, value in changes.items():
        setattr(review, key, value)
    await db.flush()
    if was_published != (review.status == PUBLISHED):
        await recompute_product_rating(db, review.product_id)
    record_audit(db, actor_id, "review.moderate", "reviews", review_id, before=before, after=changes)
    await db.commit()
    await invalidate_catalog_cache()  # product pages and cards show the rating
    await db.refresh(review)
    author = await db.get(User, review.user_id)
    product = await db.get(Product, review.product_id)
    return _admin_review(review, author.full_name if author else None, product.name_en if product else None)


async def admin_list_questions(
    db: AsyncSession, status: str | None, offset: int, limit: int, unanswered: bool | None = None
) -> tuple[list[AdminQuestionOut], int]:
    stmt = (
        select(ProductQuestion, User.full_name, Product.name_en)
        .outerjoin(User, User.id == ProductQuestion.user_id)
        .join(Product, Product.id == ProductQuestion.product_id)
    )
    if status:
        stmt = stmt.where(ProductQuestion.status == status)
    if unanswered is True:
        stmt = stmt.where(or_(ProductQuestion.answer.is_(None), func.trim(ProductQuestion.answer) == ""))
    elif unanswered is False:
        stmt = stmt.where(ProductQuestion.answer.is_not(None), func.trim(ProductQuestion.answer) != "")
    total = await _count(db, stmt)
    rows = await db.execute(stmt.order_by(ProductQuestion.id.desc()).offset(offset).limit(limit))
    return [_admin_question(q, name, product) for q, name, product in rows.all()], total


def _admin_question(
    question: ProductQuestion, author: str | None, product_name: str | None
) -> AdminQuestionOut:
    return AdminQuestionOut.model_validate(question).model_copy(
        update={"author_name": author or question.guest_name or ANONYMOUS, "product_name": product_name}
    )


async def moderate_question(
    db: AsyncSession, question_id: int, body: QuestionModerate, actor_id: int
) -> AdminQuestionOut:
    question = await db.get(ProductQuestion, question_id)
    if question is None:
        raise NotFound("Question not found")
    changes = body.model_dump(exclude_unset=True)
    if changes.get("status") == PUBLISHED and not (changes.get("answer") or question.answer):
        raise AppError("Add an answer before publishing the question", code="ANSWER_REQUIRED")
    before = {k: getattr(question, k) for k in changes}
    for key, value in changes.items():
        setattr(question, key, value)
    record_audit(
        db, actor_id, "question.moderate", "product_questions", question_id, before=before, after=changes
    )
    await db.commit()
    await db.refresh(question)
    author = await db.get(User, question.user_id) if question.user_id else None
    product = await db.get(Product, question.product_id)
    return _admin_question(
        question, author.full_name if author else None, product.name_en if product else None
    )
