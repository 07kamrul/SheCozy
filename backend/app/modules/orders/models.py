from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, IdMixin, TimestampMixin
from app.modules.orders.notes import note_in_bangla

ZERO = Decimal("0")


class Order(IdMixin, TimestampMixin, Base):
    __tablename__ = "orders"
    code: Mapped[str] = mapped_column(String(20), unique=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    customer_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(15), index=True)
    email: Mapped[str | None] = mapped_column(String(120))
    area_id: Mapped[int] = mapped_column(ForeignKey("areas.id"))
    shipping_zone_id: Mapped[int] = mapped_column(ForeignKey("shipping_zones.id"))
    address_line: Mapped[str] = mapped_column(String(255))
    landmark: Mapped[str | None] = mapped_column(String(120))
    address_text: Mapped[str] = mapped_column(String(400))  # snapshot "line, area, district, division"
    status: Mapped[str] = mapped_column(String(20), default="pending")
    payment_status: Mapped[str] = mapped_column(String(20), default="unpaid")
    payment_method: Mapped[str] = mapped_column(String(15))
    source: Mapped[str] = mapped_column(String(15), default="web")
    subtotal: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    discount_total: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=ZERO)
    shipping_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=ZERO)
    grand_total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    coupon_code: Mapped[str | None] = mapped_column(String(40))
    affiliate_user_id: Mapped[int | None] = mapped_column(BigInteger, index=True)
    customer_note: Mapped[str | None] = mapped_column(String(500))
    admin_note: Mapped[str | None] = mapped_column(Text)
    risk_score: Mapped[int] = mapped_column(SmallInteger, default=0)
    risk_reasons: Mapped[list[str]] = mapped_column(ARRAY(String(60)), default=list)
    cancel_reason: Mapped[str | None] = mapped_column(String(255))
    idempotency_key: Mapped[str | None] = mapped_column(String(64), unique=True)
    ip: Mapped[str | None] = mapped_column(String(45))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    shipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    items: Mapped[list["OrderItem"]] = relationship(lazy="selectin", cascade="all, delete-orphan")
    history: Mapped[list["OrderStatusHistory"]] = relationship(
        lazy="selectin", cascade="all, delete-orphan", order_by="OrderStatusHistory.id"
    )
    payments: Mapped[list["Payment"]] = relationship(lazy="selectin", order_by="Payment.id")
    shipments: Mapped[list["Shipment"]] = relationship(lazy="selectin", order_by="Shipment.id")

    __table_args__ = (Index("ix_orders_status_created", "status", "created_at"),)

    @property
    def amount_due(self) -> Decimal:
        """What the customer still has to pay, online or to the courier: the total less any advance."""
        nothing = Decimal("0.00")
        if self.payment_status == "paid":
            return nothing
        paid = sum((payment.amount for payment in self.payments if payment.status == "succeeded"), ZERO)
        return max(self.grand_total - paid, nothing)


class OrderItem(IdMixin, Base):
    __tablename__ = "order_items"
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("product_variants.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    product_name: Mapped[str] = mapped_column(String(200))
    product_slug: Mapped[str] = mapped_column(String(200))
    variant_label: Mapped[str] = mapped_column(String(120))
    sku: Mapped[str] = mapped_column(String(64))
    image_url: Mapped[str | None] = mapped_column(String(500))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    unit_cost: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=ZERO)
    qty: Mapped[int] = mapped_column(Integer)
    line_total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    # The line's share of orders.discount_total; NULL on orders from before it was recorded.
    discount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))


class OrderStatusHistory(IdMixin, Base):
    __tablename__ = "order_status_history"
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    from_status: Mapped[str | None] = mapped_column(String(20))
    to_status: Mapped[str] = mapped_column(String(20))
    note: Mapped[str | None] = mapped_column(String(500))
    is_note_public: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    actor_type: Mapped[str] = mapped_column(String(10), default="system")
    actor_id: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    @property
    def public_note(self) -> str | None:
        """The note as the customer may read it. Notes are for staff unless they say otherwise."""
        return self.note if self.is_note_public else None

    @property
    def public_note_bn(self) -> str | None:
        return note_in_bangla(self.public_note)


class Payment(IdMixin, TimestampMixin, Base):
    __tablename__ = "payments"
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    method: Mapped[str] = mapped_column(String(15))
    provider_ref: Mapped[str | None] = mapped_column(String(120), index=True)
    provider_txn_id: Mapped[str | None] = mapped_column(String(120))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    status: Mapped[str] = mapped_column(String(15), default="initiated")
    raw_response: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (UniqueConstraint("method", "provider_txn_id", name="uq_payments_method_txn"),)


class Refund(IdMixin, TimestampMixin, Base):
    __tablename__ = "refunds"
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    return_request_id: Mapped[int | None] = mapped_column(ForeignKey("return_requests.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    method: Mapped[str] = mapped_column(String(15))
    status: Mapped[str] = mapped_column(String(15), default="completed")
    provider_ref: Mapped[str | None] = mapped_column(String(120))
    processed_by: Mapped[int | None] = mapped_column(BigInteger)
    notes: Mapped[str | None] = mapped_column(String(500))


class Shipment(IdMixin, TimestampMixin, Base):
    __tablename__ = "shipments"
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    courier: Mapped[str] = mapped_column(String(15))
    consignment_id: Mapped[str | None] = mapped_column(String(60), index=True)
    tracking_code: Mapped[str | None] = mapped_column(String(60))
    status: Mapped[str] = mapped_column(String(20), default="booked")
    cod_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=ZERO)
    delivery_charge: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=ZERO)
    cod_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=ZERO)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    remitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    remittance_ref: Mapped[str | None] = mapped_column(String(60))
    events: Mapped[list["ShipmentEvent"]] = relationship(lazy="selectin", order_by="ShipmentEvent.id")


class ShipmentEvent(IdMixin, Base):
    __tablename__ = "shipment_events"
    shipment_id: Mapped[int] = mapped_column(ForeignKey("shipments.id", ondelete="CASCADE"), index=True)
    courier_status: Mapped[str] = mapped_column(String(60))
    mapped_status: Mapped[str] = mapped_column(String(20))
    message: Mapped[str | None] = mapped_column(String(255))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReturnRequest(IdMixin, TimestampMixin, Base):
    __tablename__ = "return_requests"
    code: Mapped[str] = mapped_column(String(20), unique=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    type: Mapped[str] = mapped_column(String(10))  # return | exchange
    reason: Mapped[str] = mapped_column(String(20))  # damaged | wrong_item | wrong_size | other
    description: Mapped[str | None] = mapped_column(String(1000))
    status: Mapped[str] = mapped_column(String(20), default="requested")
    evidence_urls: Mapped[list[str]] = mapped_column(ARRAY(String(500)), default=list)
    resolution_note: Mapped[str | None] = mapped_column(String(1000))
    items: Mapped[list["ReturnItem"]] = relationship(lazy="selectin", cascade="all, delete-orphan")


class ReturnItem(IdMixin, Base):
    __tablename__ = "return_items"
    return_request_id: Mapped[int] = mapped_column(ForeignKey("return_requests.id", ondelete="CASCADE"))
    order_item_id: Mapped[int] = mapped_column(ForeignKey("order_items.id"))
    qty: Mapped[int] = mapped_column(Integer)
    condition: Mapped[str | None] = mapped_column(String(12))  # resellable | damaged
    exchange_variant_id: Mapped[int | None] = mapped_column(ForeignKey("product_variants.id"))


class CustomerBlocklist(IdMixin, Base):
    __tablename__ = "customer_blocklist"
    phone: Mapped[str] = mapped_column(String(15), unique=True)
    reason: Mapped[str] = mapped_column(String(255))
    created_by: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
