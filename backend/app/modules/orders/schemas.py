from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.core.responses import Schema

PaymentMethod = Literal["cod", "bkash", "sslcommerz"]


class CustomerIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=10, max_length=16)
    email: EmailStr | None = None


class AddressIn(BaseModel):
    area_id: int
    address_line: str = Field(min_length=5, max_length=255)
    landmark: str | None = Field(None, max_length=120)


class LineIn(BaseModel):
    variant_id: int
    qty: int = Field(ge=1, le=10)


class QuoteIn(BaseModel):
    area_id: int
    payment_method: PaymentMethod = "cod"
    phone: str | None = Field(None, max_length=16)
    coupon_code: str | None = Field(None, max_length=40)
    buy_now: LineIn | None = None
    items: list[LineIn] | None = Field(None, min_length=1, max_length=30)


class QuoteOut(BaseModel):
    subtotal: Decimal
    discount_total: Decimal
    shipping_fee: Decimal
    grand_total: Decimal
    coupon_code: str | None
    coupon_error: str | None
    coupon_error_bn: str | None
    zone: str
    est_days_min: int
    est_days_max: int
    requires_otp: bool


class PlaceOrderIn(BaseModel):
    customer: CustomerIn
    address: AddressIn
    payment_method: PaymentMethod = "cod"
    note: str | None = Field(None, max_length=500)
    coupon_code: str | None = Field(None, max_length=40)
    otp_token: str | None = Field(None, max_length=100)
    buy_now: LineIn | None = None
    items: list[LineIn] | None = Field(None, min_length=1, max_length=30)
    affiliate_code: str | None = Field(None, max_length=20)


class AdminPlaceOrderIn(BaseModel):
    customer: CustomerIn
    address: AddressIn
    items: list[LineIn] = Field(min_length=1, max_length=50)
    payment_method: PaymentMethod = "cod"
    note: str | None = Field(None, max_length=500)
    coupon_code: str | None = None
    source: Literal["admin_phone", "whatsapp", "facebook"] = "admin_phone"


class OrderItemOut(Schema):
    id: int
    variant_id: int
    product_id: int
    product_name: str
    product_name_bn: str | None = Field(None, description="For the customer, while the name is the same.")
    product_slug: str
    variant_label: str
    variant_label_bn: str | None = Field(None, description="For the customer, while the label is the same.")
    sku: str
    image_url: str | None
    unit_price: Decimal
    qty: int
    line_total: Decimal


class StatusEventOut(Schema):
    """A step of an order as its customer sees it, without the notes that are only for staff."""

    from_status: str | None
    to_status: str
    note: str | None = Field(validation_alias="public_note")
    note_bn: str | None = Field(validation_alias="public_note_bn", description="None when somebody typed it.")
    actor_type: str
    created_at: datetime


class AdminStatusEventOut(Schema):
    from_status: str | None
    to_status: str
    note: str | None
    is_note_public: bool
    actor_type: str
    created_at: datetime


class ShipmentEventOut(Schema):
    courier_status: str
    mapped_status: str
    message: str | None
    occurred_at: datetime


class ShipmentOut(Schema):
    id: int
    courier: str
    consignment_id: str | None
    tracking_code: str | None
    status: str
    cod_amount: Decimal
    delivery_charge: Decimal
    created_at: datetime
    events: list[ShipmentEventOut]


class PaymentOut(Schema):
    id: int
    method: str
    provider_txn_id: str | None
    amount: Decimal
    status: str
    paid_at: datetime | None
    created_at: datetime


class OrderBase(Schema):
    code: str
    status: str
    payment_status: str
    payment_method: str
    customer_name: str
    phone: str
    email: str | None
    address_text: str
    area_id: int
    subtotal: Decimal
    discount_total: Decimal
    shipping_fee: Decimal
    grand_total: Decimal
    coupon_code: str | None
    customer_note: str | None
    created_at: datetime
    confirmed_at: datetime | None
    shipped_at: datetime | None
    delivered_at: datetime | None
    cancelled_at: datetime | None
    items: list[OrderItemOut]
    shipments: list[ShipmentOut]


class OrderOut(OrderBase):
    address_text_bn: str | None = Field(None, description="With the Bangla names of the area and district.")
    history: list[StatusEventOut]


class AdminOrderOut(OrderBase):
    id: int
    address_line: str
    landmark: str | None
    user_id: int | None
    source: str
    admin_note: str | None
    risk_score: int
    risk_reasons: list[str]
    cancel_reason: str | None
    amount_due: Decimal
    history: list[AdminStatusEventOut]
    payments: list[PaymentOut]


class OrderSummary(Schema):
    code: str
    status: str
    payment_status: str
    payment_method: str
    grand_total: Decimal
    item_count: int = 0
    first_image: str | None = None
    created_at: datetime


class AdminOrderRow(BaseModel):
    id: int
    code: str
    created_at: datetime
    customer_name: str
    phone: str
    item_count: int
    grand_total: Decimal
    status: str
    payment_method: str
    payment_status: str
    source: str
    risk_score: int
    courier: str | None


class PaymentAction(BaseModel):
    type: Literal["redirect"]
    url: str


class PlaceOrderOut(BaseModel):
    order: OrderOut
    payment_action: PaymentAction | None


class TrackOut(BaseModel):
    code: str
    status: str
    payment_status: str
    created_at: datetime
    grand_total: Decimal
    items: list[OrderItemOut]
    history: list[StatusEventOut]
    shipments: list[ShipmentOut]
    address_hint: str
    address_hint_bn: str | None


class StatusChangeIn(BaseModel):
    to: Literal["confirmed", "on_hold", "processing", "shipped", "delivered", "delivery_failed", "returned",
                "cancelled"]
    note: str | None = Field(None, max_length=500)
    is_note_public: bool = Field(False, description="Whether the customer can read the note.")


class BulkStatusIn(BaseModel):
    codes: list[str] = Field(min_length=1, max_length=200)
    to: Literal["confirmed", "processing", "cancelled", "on_hold"]
    note: str | None = Field(None, max_length=500)


class CancelIn(BaseModel):
    reason: str = Field(min_length=3, max_length=255)


class AdminOrderUpdate(BaseModel):
    customer_name: str | None = Field(None, min_length=2, max_length=120)
    address_line: str | None = Field(None, min_length=5, max_length=255)
    area_id: int | None = None
    landmark: str | None = None
    admin_note: str | None = Field(None, max_length=2000)
