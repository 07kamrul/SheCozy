"""Cart endpoints: guest/user carts, item limits, stock checks, coupons, merge and wishlist."""

from decimal import Decimal

from sqlalchemy import update

from app.modules.catalog.models import AttributeValue, Product, ProductImage, ProductVariant
from app.modules.inventory.models import InventoryLevel
from app.modules.promotions.models import Campaign, CampaignProduct, Coupon
from tests.factories import headers_for, make_catalog, make_customer

CART = "/api/v1/cart"
ITEMS = "/api/v1/cart/items"


async def _guest_cart(client) -> dict[str, str]:
    r = await client.post(CART)
    assert r.status_code == 201
    return {"X-Cart-Token": r.json()["data"]["token"]}


async def _add(client, headers, variant_id: int, qty: int = 1):
    return await client.post(ITEMS, json={"variant_id": variant_id, "qty": qty}, headers=headers)


async def _coupon(db, **fields) -> Coupon:
    values = {"code": "SAVE10", "type": "percent", "value": Decimal("10"), "per_customer_limit": None}
    coupon = Coupon(**{**values, **fields})
    db.add(coupon)
    await db.commit()
    return coupon


async def _set_stock(db, variant_id: int, on_hand: int) -> None:
    stmt = update(InventoryLevel).where(InventoryLevel.variant_id == variant_id)
    await db.execute(stmt.values(on_hand=on_hand))
    await db.commit()


async def test_new_guest_cart_is_empty_and_retrievable_by_token(client, db):
    h = await _guest_cart(client)
    r = await client.get(CART, headers=h)
    data = r.json()["data"]
    assert r.status_code == 200
    assert data["token"] == h["X-Cart-Token"]
    assert data["items"] == [] and data["item_count"] == 0
    assert Decimal(data["subtotal"]) == 0


async def test_adding_same_variant_twice_accumulates_qty_and_totals(client, db):
    cat = await make_catalog(db, price="650")
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id, 2)
    r = await _add(client, h, cat["variant"].id, 1)
    data = r.json()["data"]
    assert len(data["items"]) == 1
    assert data["items"][0]["qty"] == 3
    assert Decimal(data["subtotal"]) == Decimal("1950")
    assert data["items"][0]["warning"] is None


async def test_add_unknown_variant_is_not_found(client, db):
    h = await _guest_cart(client)
    r = await _add(client, h, 999999)
    assert r.status_code == 404


async def test_add_inactive_variant_is_not_found(client, db):
    cat = await make_catalog(db)
    stmt = update(ProductVariant).where(ProductVariant.id == cat["variant"].id)
    await db.execute(stmt.values(is_active=False))
    await db.commit()
    r = await _add(client, await _guest_cart(client), cat["variant"].id)
    assert r.status_code == 404


async def test_add_beyond_line_limit_is_rejected(client, db):
    cat = await make_catalog(db, stock=50)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id, 8)
    r = await _add(client, h, cat["variant"].id, 3)
    assert r.json()["error"]["code"] == "QTY_LIMIT"
    assert r.json()["error"]["message_bn"] == "একটি পণ্য সর্বোচ্চ ১০টি নেওয়া যায়।"


async def test_add_qty_over_schema_max_is_validation_error(client, db):
    cat = await make_catalog(db)
    r = await _add(client, await _guest_cart(client), cat["variant"].id, 11)
    assert r.status_code == 422


async def test_add_more_than_stock_reports_available(client, db):
    cat = await make_catalog(db, stock=2)
    r = await _add(client, await _guest_cart(client), cat["variant"].id, 3)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "OUT_OF_STOCK"
    assert r.json()["error"]["message_bn"] == "স্টকে আর মাত্র ২টি আছে।"


async def test_update_item_qty(client, db):
    cat = await make_catalog(db)
    h = await _guest_cart(client)
    item_id = (await _add(client, h, cat["variant"].id)).json()["data"]["items"][0]["id"]
    r = await client.patch(f"{ITEMS}/{item_id}", json={"qty": 4}, headers=h)
    assert r.status_code == 200
    assert r.json()["data"]["items"][0]["qty"] == 4


async def test_update_item_beyond_stock_conflicts(client, db):
    cat = await make_catalog(db, stock=3)
    h = await _guest_cart(client)
    item_id = (await _add(client, h, cat["variant"].id)).json()["data"]["items"][0]["id"]
    r = await client.patch(f"{ITEMS}/{item_id}", json={"qty": 5}, headers=h)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "OUT_OF_STOCK"


async def test_update_unknown_item_is_not_found(client, db):
    r = await client.patch(f"{ITEMS}/424242", json={"qty": 1}, headers=await _guest_cart(client))
    assert r.status_code == 404


async def test_update_qty_zero_is_validation_error(client, db):
    r = await client.patch(f"{ITEMS}/1", json={"qty": 0}, headers=await _guest_cart(client))
    assert r.status_code == 422


async def _bag_with_34(client, db, qty: int = 2):
    """A bag with size 34, of which ten are in stock, next to a size 36 with five."""
    cat = await make_catalog(db)
    await _set_stock(db, cat["oos_variant"].id, 5)
    h = await _guest_cart(client)
    item = (await _add(client, h, cat["variant"].id, qty)).json()["data"]["items"][0]
    return cat, h, item


async def _other_product(db, cat) -> ProductVariant:
    other = Product(slug="other", name_en="Other", primary_category_id=cat["category"].id, status="active")
    other.variants = [ProductVariant(sku="SC-OTHER", price=Decimal("400"))]
    db.add(other)
    await db.flush()
    variant = other.variants[0]
    db.add(InventoryLevel(variant_id=variant.id, warehouse_id=cat["warehouse"].id, on_hand=5))
    await db.commit()
    return variant


async def test_line_lists_the_other_options_of_its_product(client, db):
    _cat, _h, item = await _bag_with_34(client, db)
    options = [(o["size"], o["color"], o["available"], o["in_stock"]) for o in item["sibling_variants"]]
    assert options == [("34", "Black", 10, True), ("36", "Black", 5, True)]
    assert [Decimal(o["price"]) for o in item["sibling_variants"]] == [Decimal("650"), Decimal("650")]


async def test_option_prices_include_the_campaign_discount(client, db):
    cat, h, _item = await _bag_with_34(client, db)
    campaign = Campaign(slug="eid", name="Eid")
    db.add(campaign)
    await db.flush()
    discount = {"product_id": cat["product"].id, "discount_percent": Decimal("10")}
    db.add(CampaignProduct(campaign_id=campaign.id, **discount))
    await db.commit()
    line = (await client.get(CART, headers=h)).json()["data"]["items"][0]
    assert {o["price"] for o in line["sibling_variants"]} == {line["unit_price"]}


async def test_swapping_the_option_keeps_the_line_and_its_qty(client, db):
    cat, h, item = await _bag_with_34(client, db)
    wanted = cat["oos_variant"].id
    r = await client.patch(f"{ITEMS}/{item['id']}", json={"variant_id": wanted}, headers=h)
    data = r.json()["data"]
    assert r.status_code == 200
    assert [(i["id"], i["variant_id"], i["qty"]) for i in data["items"]] == [(item["id"], wanted, 2)]
    assert "36" in data["items"][0]["variant_label"]
    assert Decimal(data["subtotal"]) == Decimal("1300")


async def test_swapping_to_an_option_already_in_the_bag_joins_the_lines(client, db):
    cat, h, item = await _bag_with_34(client, db)
    wanted = cat["oos_variant"].id
    await _add(client, h, wanted, 1)
    r = await client.patch(f"{ITEMS}/{item['id']}", json={"variant_id": wanted}, headers=h)
    data = r.json()["data"]
    assert [(i["variant_id"], i["qty"]) for i in data["items"]] == [(wanted, 3)]


async def test_swapping_to_an_option_without_enough_stock_changes_nothing(client, db):
    cat, h, item = await _bag_with_34(client, db)
    await _set_stock(db, cat["oos_variant"].id, 1)
    body = {"variant_id": cat["oos_variant"].id}
    r = await client.patch(f"{ITEMS}/{item['id']}", json=body, headers=h)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "OUT_OF_STOCK"
    kept = (await client.get(CART, headers=h)).json()["data"]["items"][0]
    assert (kept["variant_id"], kept["qty"]) == (cat["variant"].id, 2)


async def test_swapping_to_another_product_is_refused(client, db):
    cat, h, item = await _bag_with_34(client, db)
    other = await _other_product(db, cat)
    r = await client.patch(f"{ITEMS}/{item['id']}", json={"variant_id": other.id}, headers=h)
    assert r.json()["error"]["code"] == "INVALID_VARIANT"


async def test_joined_lines_keep_to_the_line_limit(client, db):
    cat, h, item = await _bag_with_34(client, db, qty=6)
    wanted = cat["oos_variant"].id
    await _set_stock(db, wanted, 20)
    await _add(client, h, wanted, 5)
    r = await client.patch(f"{ITEMS}/{item['id']}", json={"variant_id": wanted}, headers=h)
    assert r.json()["error"]["code"] == "QTY_LIMIT"


async def test_nobody_can_swap_an_item_of_another_bag(client, db):
    cat, _h, item = await _bag_with_34(client, db)
    stranger = await _guest_cart(client)
    body = {"variant_id": cat["oos_variant"].id}
    r = await client.patch(f"{ITEMS}/{item['id']}", json=body, headers=stranger)
    assert r.status_code == 404


async def test_update_without_any_change_is_refused(client, db):
    _cat, h, item = await _bag_with_34(client, db)
    r = await client.patch(f"{ITEMS}/{item['id']}", json={}, headers=h)
    assert r.json()["error"]["code"] == "INVALID_UPDATE"


async def test_remove_item_empties_cart(client, db):
    cat = await make_catalog(db)
    h = await _guest_cart(client)
    item_id = (await _add(client, h, cat["variant"].id)).json()["data"]["items"][0]["id"]
    r = await client.delete(f"{ITEMS}/{item_id}", headers=h)
    assert r.status_code == 200
    assert r.json()["data"]["items"] == []


async def test_remove_unknown_item_is_not_found(client, db):
    r = await client.delete(f"{ITEMS}/424242", headers=await _guest_cart(client))
    assert r.status_code == 404


async def test_view_warns_when_stock_drops_below_cart_qty(client, db):
    cat = await make_catalog(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id, 3)
    await _set_stock(db, cat["variant"].id, 1)
    line = (await client.get(CART, headers=h)).json()["data"]["items"][0]
    assert line["warning"] == "Only 1 left"


async def test_view_warns_out_of_stock_when_stock_is_zero(client, db):
    cat = await make_catalog(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id)
    await _set_stock(db, cat["variant"].id, 0)
    line = (await client.get(CART, headers=h)).json()["data"]["items"][0]
    assert line["warning"] == "Out of stock"


async def test_view_warns_when_product_is_no_longer_sellable(client, db):
    cat = await make_catalog(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id)
    await db.execute(update(Product).where(Product.id == cat["product"].id).values(status="draft"))
    await db.commit()
    line = (await client.get(CART, headers=h)).json()["data"]["items"][0]
    assert line["warning"] == "This item is no longer available"


async def test_apply_coupon_discounts_cart_and_normalises_code(client, db):
    cat = await make_catalog(db, price="1000")
    await _coupon(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id)
    r = await client.post(f"{CART}/coupon", json={"code": " save10 "}, headers=h)
    data = r.json()["data"]
    assert r.status_code == 200
    assert data["coupon_code"] == "SAVE10"
    assert Decimal(data["discount"]) == Decimal("100")


async def test_apply_coupon_to_empty_cart_is_rejected(client, db):
    await _coupon(db)
    r = await client.post(f"{CART}/coupon", json={"code": "SAVE10"}, headers=await _guest_cart(client))
    assert r.json()["error"]["code"] == "CART_EMPTY"


async def test_apply_unknown_coupon_is_rejected(client, db):
    cat = await make_catalog(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id)
    r = await client.post(f"{CART}/coupon", json={"code": "NOPE"}, headers=h)
    assert r.status_code >= 400
    assert (await client.get(CART, headers=h)).json()["data"]["coupon_code"] is None


async def test_coupon_that_becomes_invalid_shows_coupon_error(client, db):
    cat = await make_catalog(db, price="1000")
    coupon = await _coupon(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id)
    await client.post(f"{CART}/coupon", json={"code": "SAVE10"}, headers=h)
    await db.execute(update(Coupon).where(Coupon.id == coupon.id).values(is_active=False))
    await db.commit()
    data = (await client.get(CART, headers=h)).json()["data"]
    assert data["coupon_error"]
    assert Decimal(data["discount"]) == 0


async def test_remove_coupon_clears_code(client, db):
    cat = await make_catalog(db, price="1000")
    await _coupon(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id)
    await client.post(f"{CART}/coupon", json={"code": "SAVE10"}, headers=h)
    r = await client.delete(f"{CART}/coupon", headers=h)
    assert r.json()["data"]["coupon_code"] is None


async def test_logged_in_user_gets_same_cart_without_token(client, db):
    cat = await make_catalog(db)
    auth = headers_for(await make_customer(db))
    await _add(client, auth, cat["variant"].id, 2)
    data = (await client.get(CART, headers=auth)).json()["data"]
    assert data["item_count"] == 2


async def test_guest_token_is_adopted_by_logged_in_user(client, db):
    cat = await make_catalog(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id)
    auth = headers_for(await make_customer(db))
    r = await client.get(CART, headers={**h, **auth})
    assert r.json()["data"]["token"] == h["X-Cart-Token"]
    assert (await client.get(CART, headers=auth)).json()["data"]["item_count"] == 1


async def test_user_cart_is_not_reachable_by_token_alone(client, db):
    cat = await make_catalog(db)
    auth = headers_for(await make_customer(db))
    token = (await _add(client, auth, cat["variant"].id)).json()["data"]["token"]
    r = await client.get(CART, headers={"X-Cart-Token": token})
    assert r.json()["data"]["token"] != token
    assert r.json()["data"]["items"] == []


async def test_merge_combines_guest_items_into_user_cart_and_caps_qty(client, db):
    cat = await make_catalog(db, stock=50)
    vid = cat["variant"].id
    auth = headers_for(await make_customer(db))
    await _add(client, auth, vid, 6)
    h = await _guest_cart(client)
    await _add(client, h, vid, 6)
    r = await client.post(f"{CART}/merge", json={"cart_token": h["X-Cart-Token"]}, headers=auth)
    assert r.status_code == 200
    assert r.json()["data"]["items"][0]["qty"] == 10


async def test_merge_moves_new_items_and_coupon_then_deletes_guest_cart(client, db):
    cat = await make_catalog(db, price="1000")
    await _coupon(db)
    h = await _guest_cart(client)
    await _add(client, h, cat["variant"].id, 2)
    await client.post(f"{CART}/coupon", json={"code": "SAVE10"}, headers=h)
    auth = headers_for(await make_customer(db))
    r = await client.post(f"{CART}/merge", json={"cart_token": h["X-Cart-Token"]}, headers=auth)
    data = r.json()["data"]
    assert data["item_count"] == 2
    assert data["coupon_code"] == "SAVE10"
    assert (await client.get(CART, headers=h)).json()["data"]["token"] != h["X-Cart-Token"]


async def test_merge_with_unknown_token_returns_user_cart(client, db):
    auth = headers_for(await make_customer(db))
    r = await client.post(f"{CART}/merge", json={"cart_token": "does-not-exist"}, headers=auth)
    assert r.status_code == 200
    assert r.json()["data"]["items"] == []


async def test_merge_requires_login(client, db):
    r = await client.post(f"{CART}/merge", json={"cart_token": "does-not-exist"})
    assert r.status_code == 401


async def _product_in_two_colours(db) -> dict[str, int]:
    """Photos in this order: black, then red. Gives the variant ids of black, red and blue (no photo)."""
    cat = await make_catalog(db)
    product, black = cat["product"], cat["variant"]
    black_value = next(v for v in black.values if v.value == "black")
    red_value, blue_value = (
        AttributeValue(attribute_id=black_value.attribute_id, value=name.lower(), label_en=name)
        for name in ("Red", "Blue")
    )
    db.add_all([red_value, blue_value])
    await db.flush()
    red, blue = (
        ProductVariant(product_id=product.id, sku=f"SC-{value.value}", price=Decimal("650"), values=[value])
        for value in (red_value, blue_value)
    )
    db.add_all([red, blue])
    await db.flush()
    db.add_all([
        ProductImage(product_id=product.id, url="/media/uploads/black.jpg", sort_order=0,
                     color_value_id=black_value.id),
        ProductImage(product_id=product.id, url="/media/uploads/red.jpg", sort_order=1,
                     color_value_id=red_value.id),
        *(InventoryLevel(variant_id=v.id, warehouse_id=cat["warehouse"].id, on_hand=5) for v in (red, blue)),
    ])
    ids = {"black": black.id, "red": red.id, "blue": blue.id}
    await db.commit()
    db.expire_all()
    return ids


async def test_cart_shows_the_photo_of_the_chosen_colour(client, db):
    ids = await _product_in_two_colours(db)
    h = await _guest_cart(client)
    for name in ("black", "red", "blue"):
        await _add(client, h, ids[name])
    data = (await client.get(CART, headers=h)).json()["data"]
    photos = {line["variant_id"]: line["image_url"] for line in data["items"]}
    assert photos[ids["black"]] == "/media/uploads/black.jpg"
    assert photos[ids["red"]] == "/media/uploads/red.jpg"
    assert photos[ids["blue"]] == "/media/uploads/black.jpg"  # no photo in blue: the first one, as before


async def test_wishlist_add_list_and_remove(client, db):
    cat = await make_catalog(db)
    pid = cat["product"].id
    auth = headers_for(await make_customer(db))
    assert (await client.post(f"/api/v1/me/wishlist/{pid}", headers=auth)).status_code == 201
    assert (await client.post(f"/api/v1/me/wishlist/{pid}", headers=auth)).status_code == 201
    items = (await client.get("/api/v1/me/wishlist", headers=auth)).json()["data"]
    assert [i["id"] for i in items] == [pid]
    assert (await client.delete(f"/api/v1/me/wishlist/{pid}", headers=auth)).status_code == 200
    assert (await client.get("/api/v1/me/wishlist", headers=auth)).json()["data"] == []


async def test_wishlist_unknown_product_is_not_found(client, db):
    auth = headers_for(await make_customer(db))
    assert (await client.post("/api/v1/me/wishlist/999999", headers=auth)).status_code == 404


async def test_wishlist_remove_missing_item_is_noop(client, db):
    auth = headers_for(await make_customer(db))
    assert (await client.delete("/api/v1/me/wishlist/999999", headers=auth)).status_code == 200


async def test_wishlist_requires_login(client, db):
    assert (await client.get("/api/v1/me/wishlist")).status_code == 401
