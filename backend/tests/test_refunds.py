"""What a return pays back, what it does to the stock, and which returns are refused."""

import asyncio
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select, update

from app.modules.catalog.models import Category, Product, ProductVariant
from app.modules.inventory.models import InventoryLevel
from app.modules.orders.models import (
    Order,
    OrderItem,
    OrderStatusHistory,
    Refund,
    ReturnItem,
    ReturnRequest,
)
from app.modules.promotions.models import Coupon
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff

PHONE = "+8801712345678"
RETURNS = "/api/v1/admin/returns"


class Shop:
    """A customer with a delivered order, and the staff who decide on its returns."""

    def __init__(self, client, db, area: int, catalog: dict, staff: dict, customer: dict):
        self.client, self.db, self.area = client, db, area
        self.catalog, self.staff, self.customer = catalog, staff, customer

    async def order(self, *lines: tuple[int, int], coupon: str | None = None, deliver: bool = True) -> str:
        body = {
            "customer": {"name": "Test Buyer", "phone": PHONE},
            "address": {"area_id": self.area, "address_line": "House 1, Road 2"},
            "payment_method": "cod",
            "items": [{"variant_id": variant, "qty": qty} for variant, qty in lines],
            "coupon_code": coupon,
        }
        placed = await self.client.post("/api/v1/orders", json=body, headers=self.customer)
        assert placed.status_code == 201, placed.text
        code = placed.json()["data"]["order"]["code"]
        end = "delivered" if deliver else "delivery_failed"
        await self.move(code, "confirmed", "processing", "shipped", end)
        return code

    async def move(self, code: str, *statuses: str) -> None:
        for to in statuses:
            url = f"/api/v1/admin/orders/{code}/status"
            answer = await self.client.post(url, json={"to": to}, headers=self.staff)
            assert answer.status_code == 200, (to, answer.text)

    async def item_ids(self, code: str) -> dict[int, int]:
        """Ids of the order's items by variant."""
        stmt = select(OrderItem.variant_id, OrderItem.id).join(Order).where(Order.code == code)
        return {variant: item for variant, item in (await self.db.execute(stmt)).all()}

    async def ask(self, code: str, *lines: tuple[int, int], type_: str = "return", wanted: int | None = None):
        items = await self.item_ids(code)
        body = {
            "type": type_,
            "reason": "wrong_size",
            "lines": [
                {"order_item_id": items[variant], "qty": qty, "exchange_variant_id": wanted}
                for variant, qty in lines
            ],
        }
        return await self.client.post(f"/api/v1/me/orders/{code}/returns", json=body, headers=self.customer)

    async def request(self, code: str, *lines: tuple[int, int], **options) -> str:
        answer = await self.ask(code, *lines, **options)
        assert answer.status_code == 201, answer.text
        return answer.json()["data"]["code"]

    async def decide(self, request: str, to: str, note: str | None = None):
        return await self.client.post(
            f"{RETURNS}/{request}/decision", json={"to": to, "note": note}, headers=self.staff
        )

    async def run(self, request: str, *steps: str) -> None:
        for to in steps:
            answer = await self.decide(request, to)
            assert answer.status_code == 200, (to, answer.text)

    async def shown_amount(self, request: str) -> str | None:
        answer = await self.client.get(f"{RETURNS}/{request}", headers=self.staff)
        return answer.json()["data"]["refund_amount"]

    async def stock(self, variant: int) -> int:
        stmt = select(InventoryLevel.on_hand).where(InventoryLevel.variant_id == variant)
        return (await self.db.execute(stmt)).scalar_one()

    async def status(self, code: str) -> str:
        return (await self.db.execute(select(Order.status).where(Order.code == code))).scalar_one()

    async def refunds(self) -> list[Decimal]:
        return list((await self.db.execute(select(Refund.amount).order_by(Refund.id))).scalars())


@pytest.fixture
async def shop(client, db) -> Shop:
    locations, catalog = await make_locations(db), await make_catalog(db, stock=10, price="650")
    await db.execute(
        update(InventoryLevel)
        .where(InventoryLevel.variant_id == catalog["oos_variant"].id)
        .values(on_hand=10)
    )
    await db.commit()
    staff = headers_for(await make_staff(db, super_admin=True))
    customer = headers_for(await make_customer(db, phone=PHONE))
    return Shop(client, db, locations["inside_area"], catalog, staff, customer)


@pytest.fixture
def bra(shop) -> int:
    return shop.catalog["variant"].id


@pytest.fixture
def other_size(shop) -> int:
    return shop.catalog["oos_variant"].id


async def _coupon(db, **values) -> str:
    db.add(Coupon(**{"code": "SAVE", "type": "percent", "value": Decimal("30"), **values}))
    await db.commit()
    return "SAVE"


async def _other_product(shop: Shop) -> tuple[int, int]:
    """A second product for 650, of another category. Returns the ids of its category and its variant."""
    nightwear = Category(slug="nightwear", name_en="Nightwear")
    shop.db.add(nightwear)
    await shop.db.flush()
    variant = ProductVariant(sku="NIGHTY", price=Decimal("650"), cost_price=Decimal("300"))
    shop.db.add(
        Product(slug="nighty", name_en="Nighty", status="active", primary_category_id=nightwear.id,
                categories=[nightwear], variants=[variant])
    )
    await shop.db.flush()
    warehouse = shop.catalog["warehouse"]
    shop.db.add(InventoryLevel(variant_id=variant.id, warehouse_id=warehouse.id, on_hand=10))
    await shop.db.commit()
    return nightwear.id, variant.id


# ---------- the amount ----------


@pytest.mark.parametrize(("returned", "expected"), [(2, "910.00"), (1, "455.00")])
async def test_refund_is_what_was_paid_after_the_coupon(shop, db, bra, returned, expected):
    code = await shop.order((bra, 2), coupon=await _coupon(db))  # 1300 - 390

    request = await shop.request(code, (bra, returned))
    await shop.run(request, "approved", "received", "refunded")

    assert await shop.refunds() == [Decimal(expected)]


async def test_coupon_for_one_product_only_lowers_the_refund_of_that_product(shop, db, bra):
    nightwear, nighty = await _other_product(shop)
    coupon = await _coupon(db, scope="categories", scope_ids=[nightwear], value=Decimal("50"))
    code = await shop.order((bra, 1), (nighty, 1), coupon=coupon)

    for variant in (bra, nighty):
        await shop.run(await shop.request(code, (variant, 1)), "approved", "received", "refunded")

    assert await shop.refunds() == [Decimal("650.00"), Decimal("325.00")]


async def test_old_order_without_a_share_per_line_splits_its_coupon_evenly(shop, db, bra, other_size):
    code = await shop.order((bra, 1), (other_size, 1), coupon=await _coupon(db))
    await db.execute(update(OrderItem).values(discount=None))
    await db.commit()

    await shop.run(await shop.request(code, (bra, 1)), "approved", "received", "refunded")

    assert await shop.refunds() == [Decimal("455.00")]


@pytest.mark.parametrize(
    ("discount", "amounts"),
    [
        ("100", ["616.67", "616.66", "616.67"]),  # 1850 for three pieces
        ("950", ["333.33", "333.34", "333.33"]),  # 1000 for three pieces
    ],
)
async def test_refunds_piece_by_piece_add_up_to_exactly_what_was_paid(shop, db, bra, discount, amounts):
    code = await shop.order((bra, 3), coupon=await _coupon(db, type="fixed", value=Decimal(discount)))
    await db.execute(update(Order).values(payment_status="paid"))
    await db.commit()

    for _ in range(3):
        await shop.run(await shop.request(code, (bra, 1)), "approved", "received", "refunded")

    assert await shop.refunds() == [Decimal(amount) for amount in amounts]
    assert (await db.execute(select(Order.payment_status))).scalar_one() == "refunded"


async def test_two_clicks_on_refunded_pay_back_once(shop, bra):
    code = await shop.order((bra, 1))
    request = await shop.request(code, (bra, 1))
    await shop.run(request, "approved", "received")

    clicks = await asyncio.gather(*(shop.decide(request, "refunded") for _ in range(2)))

    assert [click.status_code for click in clicks] == [200, 200]
    assert await shop.refunds() == [Decimal("650.00")]


async def test_staff_see_the_amount_before_they_pay_it_and_customers_do_not(shop, db, bra):
    code = await shop.order((bra, 2), coupon=await _coupon(db))
    first, second = await shop.request(code, (bra, 1)), None
    await shop.run(first, "approved", "received")

    expected = await shop.shown_amount(first)
    await shop.run(first, "refunded")
    paid = await shop.shown_amount(first)
    second = await shop.request(code, (bra, 1))
    await shop.run(second, "rejected")
    listed = (await shop.client.get(RETURNS, headers=shop.staff)).json()["data"]
    mine = (await shop.client.get("/api/v1/me/returns", headers=shop.customer)).json()["data"]

    assert (expected, paid) == ("455.00", "455.00")
    assert {r["code"]: r["refund_amount"] for r in listed} == {first: "455.00", second: None}
    assert all("refund_amount" not in r for r in mine)


@pytest.mark.parametrize(("pieces", "expected"), [(1, "partially_refunded"), (2, "refunded")])
async def test_paid_order_says_whether_all_of_it_was_refunded(shop, db, bra, pieces, expected):
    code = await shop.order((bra, 2))
    await db.execute(update(Order).values(payment_status="paid"))
    await db.commit()

    await shop.run(await shop.request(code, (bra, pieces)), "approved", "received", "refunded")

    stmt = select(Order.payment_status).where(Order.code == code)
    assert (await db.execute(stmt)).scalar_one() == expected


# ---------- which returns are refused ----------


async def test_piece_that_was_refunded_cannot_be_returned_again(shop, bra, other_size):
    code = await shop.order((bra, 1), (other_size, 1))
    await shop.run(await shop.request(code, (bra, 1)), "approved", "received", "refunded", "completed")

    again = await shop.ask(code, (bra, 1))

    assert again.status_code == 409, again.text
    assert again.json()["error"]["code"] == "RETURN_QTY_TOO_HIGH"


async def test_item_named_twice_counts_twice(shop, bra):
    code = await shop.order((bra, 2))

    answer = await shop.ask(code, (bra, 2), (bra, 1))

    assert answer.status_code == 409, answer.text
    assert answer.json()["error"]["code"] == "RETURN_QTY_TOO_HIGH"


async def test_two_taps_send_one_request(shop, db, bra):
    code = await shop.order((bra, 1))

    taps = await asyncio.gather(*(shop.ask(code, (bra, 1)) for _ in range(2)))

    assert sorted(tap.status_code for tap in taps) == [201, 409]
    assert (await db.execute(select(func.count()).select_from(ReturnRequest))).scalar_one() == 1


async def test_parcel_that_never_arrived_has_nothing_to_return(shop, bra):
    code = await shop.order((bra, 1), deliver=False)
    await shop.move(code, "returned")

    answer = await shop.ask(code, (bra, 1))

    assert answer.status_code == 409, answer.text
    assert answer.json()["error"]["code"] == "ORDER_NOT_DELIVERED"


@pytest.mark.parametrize(
    ("name", "slug", "is_returnable"),
    [
        ("Panty", "panty", False),
        ("Panties", "panties", False),
        ("Cotton Panty", "cotton-panty", False),
        ("Bra Panty Set", "bra-panty-set", False),
        ("Bikini Set", "bikini-set", False),
        ("Cotton Briefs", "cotton-briefs", False),
        ("Thongs", "thongs", False),
        ("G-String", "g-string", False),
        ("See More", "panty", False),
        ("Push Up Bra", "push-up-bra", True),
        ("Two Piece Set", "two-piece-set", True),
        ("Body Suit", "body-suit", True),
    ],
)
async def test_panties_and_sets_with_one_cannot_come_back(shop, db, bra, name, slug, is_returnable):
    """The same words as in returnable.ts of the storefront, which says it on the product page."""
    await db.execute(update(Category).values(name_en=name, slug=slug))
    await db.commit()
    code = await shop.order((bra, 1))

    answer = await shop.ask(code, (bra, 1))

    if is_returnable:
        assert answer.status_code == 201, answer.text
    else:
        assert answer.status_code == 400, answer.text
        assert answer.json()["error"]["code"] == "NOT_RETURNABLE"


# ---------- stock and the order ----------


async def test_rejecting_a_received_return_undoes_its_receipt(shop, bra):
    code = await shop.order((bra, 2))
    before = await shop.stock(bra)
    request = await shop.request(code, (bra, 2))
    await shop.run(request, "approved", "received")
    assert (await shop.stock(bra), await shop.status(code)) == (before + 2, "returned")

    await shop.run(request, "rejected")

    assert (await shop.stock(bra), await shop.status(code)) == (before, "delivered")


async def test_rejected_return_does_not_start_the_days_to_ask_again(shop, db, bra):
    code = await shop.order((bra, 1))
    last_week = datetime.now(UTC) - timedelta(days=7)
    request = await shop.request(code, (bra, 1))
    await db.execute(update(Order).values(delivered_at=last_week))
    await db.commit()
    await shop.run(request, "approved", "received", "rejected")

    again = await shop.ask(code, (bra, 1))

    assert again.status_code == 400, again.text
    assert again.json()["error"]["code"] == "RETURN_WINDOW_PASSED"
    assert "৩ দিনের মধ্যে" in again.json()["error"]["message_bn"]


async def test_return_cannot_be_rejected_once_its_pieces_are_sold_again(shop, db, bra):
    code = await shop.order((bra, 2))
    request = await shop.request(code, (bra, 2))
    await shop.run(request, "approved", "received")
    await db.execute(update(InventoryLevel).values(reserved=InventoryLevel.on_hand))
    await db.commit()
    before = await shop.stock(bra)

    answer = await shop.decide(request, "rejected", "Worn")

    assert answer.status_code == 409, answer.text
    assert answer.json()["error"]["code"] == "RETURN_RESOLD"
    assert (await shop.stock(bra), await shop.status(code)) == (before, "returned")


async def test_order_stays_returned_while_another_of_its_returns_is_accepted(shop, bra, other_size):
    code = await shop.order((bra, 1), (other_size, 1))
    refused = await shop.request(code, (bra, 1))
    accepted = await shop.request(code, (other_size, 1))
    for request in (refused, accepted):
        await shop.run(request, "approved", "received")

    await shop.run(refused, "rejected")

    assert await shop.status(code) == "returned"


async def test_order_that_staff_marked_as_returned_stays_so(shop, bra):
    code = await shop.order((bra, 1))
    request = await shop.request(code, (bra, 1))
    await shop.move(code, "returned")

    await shop.run(request, "approved", "received", "rejected")

    assert await shop.status(code) == "returned"


async def test_pieces_go_into_stock_once_when_staff_took_the_whole_parcel_back(shop, bra):
    code = await shop.order((bra, 2))
    before = await shop.stock(bra)
    request = await shop.request(code, (bra, 1))
    await shop.move(code, "returned")

    await shop.run(request, "approved", "received")
    received = await shop.stock(bra)
    await shop.run(request, "rejected")

    assert (received, await shop.stock(bra)) == (before + 2, before + 2)


async def test_damaged_piece_is_not_for_sale_again(shop, db, bra):
    code = await shop.order((bra, 2))
    before = await shop.stock(bra)
    request = await shop.request(code, (bra, 2))
    await db.execute(update(ReturnItem).values(condition="damaged"))
    await db.commit()

    await shop.run(request, "approved", "received")

    assert await shop.stock(bra) == before


async def test_exchange_puts_the_returned_piece_back_and_not_the_wanted_one(shop, bra, other_size):
    code = await shop.order((bra, 1))
    before = (await shop.stock(bra), await shop.stock(other_size))
    request = await shop.request(code, (bra, 1), type_="exchange", wanted=other_size)

    await shop.run(request, "approved", "received")

    assert (await shop.stock(bra), await shop.stock(other_size)) == (before[0] + 1, before[1])


async def test_exchange_is_completed_without_paying_money_back(shop, bra, other_size):
    code = await shop.order((bra, 1))
    request = await shop.request(code, (bra, 1), type_="exchange", wanted=other_size)

    await shop.run(request, "approved", "received", "completed")

    assert await shop.refunds() == []
    assert await shop.shown_amount(request) is None


async def test_exchange_for_an_option_that_does_not_exist_is_refused(shop, bra):
    code = await shop.order((bra, 1))

    answer = await shop.ask(code, (bra, 1), type_="exchange", wanted=999_999)

    assert answer.status_code == 404, answer.text


async def test_return_cannot_be_completed_before_it_is_refunded(shop, bra):
    code = await shop.order((bra, 1))
    request = await shop.request(code, (bra, 1))
    await shop.run(request, "approved", "received")

    answer = await shop.decide(request, "completed")

    assert answer.status_code == 409
    assert answer.json()["error"]["code"] == "BAD_RETURN_STATUS"


async def test_history_tells_staff_why_the_order_is_delivered_again(shop, db, bra):
    code = await shop.order((bra, 1))
    request = await shop.request(code, (bra, 1))
    await shop.run(request, "approved", "received", "rejected")

    stmt = select(OrderStatusHistory).order_by(OrderStatusHistory.id.desc()).limit(2)
    last, received = (await db.execute(stmt)).scalars().all()

    assert (received.to_status, received.note) == ("returned", f"Return {request} received")
    assert (last.from_status, last.to_status) == ("returned", "delivered")
    assert last.note == f"Return {request} rejected"
