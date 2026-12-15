from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.users.models import Address, RefreshToken, User
from tests.factories import headers_for, make_customer, make_locations

ME = "/api/v1/me"
ADDR = "/api/v1/me/addresses"
OTHER_PHONE = "+8801722222222"
SECRET_KEYS = {"password_hash", "password", "access_token", "refresh_token", "token_hash"}


def _address(area_id: int, **overrides: object) -> dict:
    body = {"label": "Home", "recipient_name": "Nusrat", "phone": "01712345678", "area_id": area_id,
            "address_line": "House 12, Road 3, Mirpur", "landmark": "Near mosque"}
    return {**body, **overrides}


async def _otp_login(client: AsyncClient, phone: str = "01712345678") -> dict:
    res = await client.post("/api/v1/auth/otp/request", json={"phone": phone})
    code = res.json()["data"]["debug_code"]
    res = await client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code,
                                                              "full_name": "Nusrat"})
    assert res.status_code == 200, res.text
    return res.json()["data"]


async def test_profile_requires_authentication(client: AsyncClient) -> None:
    for method in ("GET", "PATCH", "DELETE"):
        res = await client.request(method, ME, json={})
        assert res.status_code == 401, method
    assert (await client.get(ADDR)).status_code == 401
    assert (await client.post(ADDR, json={})).status_code in (401, 422)
    assert (await client.put(f"{ADDR}/1", json={})).status_code in (401, 422)
    assert (await client.delete(f"{ADDR}/1")).status_code == 401


async def test_get_profile_returns_user_without_secrets(client: AsyncClient, db: AsyncSession) -> None:
    user = await make_customer(db)
    res = await client.get(ME, headers=headers_for(user))
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["id"] == user.id
    assert data["kind"] == "customer"
    assert data["phone"] == "+8801711111111"
    assert data["permissions"] == []
    assert not SECRET_KEYS & data.keys()


async def test_registered_profile_does_not_leak_password_hash(client: AsyncClient) -> None:
    body = {"full_name": "Rina", "phone": "01712345678", "email": "rina@example.com",
            "password": "secret-pass"}
    assert (await client.post("/api/v1/auth/register", json=body)).status_code == 201
    login = await client.post("/api/v1/auth/login", json={"identifier": "rina@example.com",
                                                             "password": "secret-pass"})
    token = login.json()["data"]["access_token"]
    res = await client.get(ME, headers={"Authorization": f"Bearer {token}"})
    assert res.json()["data"]["email"] == "rina@example.com"
    assert "secret-pass" not in res.text
    assert "$" not in res.text  # no hash material such as argon2/bcrypt prefixes


async def test_update_profile_changes_only_sent_fields(client: AsyncClient, db: AsyncSession) -> None:
    user = await make_customer(db)
    body = {"full_name": "Nusrat Jahan", "email": "nusrat@example.com", "locale": "bn",
            "marketing_opt_in": True}
    res = await client.patch(ME, json=body, headers=headers_for(user))
    assert res.status_code == 200
    data = res.json()["data"]
    assert {k: data[k] for k in body} == body
    assert data["phone"] == "+8801711111111"
    assert not SECRET_KEYS & data.keys()

    res = await client.patch(ME, json={"locale": "en"}, headers=headers_for(user))
    assert res.json()["data"]["locale"] == "en"
    assert res.json()["data"]["full_name"] == "Nusrat Jahan"


async def test_update_profile_rejects_invalid_fields(client: AsyncClient, db: AsyncSession) -> None:
    user = await make_customer(db)
    for body in ({"email": "not-an-email"}, {"locale": "fr"}, {"full_name": "A"}, {"full_name": "x" * 121}):
        res = await client.patch(ME, json=body, headers=headers_for(user))
        assert res.status_code == 422, body
    res = await client.get(ME, headers=headers_for(user))
    assert res.json()["data"]["full_name"] == "Customer"


async def test_delete_account_anonymizes_and_revokes_everything(
    client: AsyncClient, db: AsyncSession,
) -> None:
    session = await _otp_login(client)
    headers = {"Authorization": f"Bearer {session['access_token']}"}
    area_id = (await make_locations(db))["inside_area"]
    assert (await client.post(ADDR, json=_address(area_id), headers=headers)).status_code == 201

    res = await client.delete(ME, headers=headers)
    assert res.status_code == 200
    assert res.json()["success"] is True

    user_id = session["user"]["id"]
    db.expire_all()
    user = await db.get(User, user_id)
    assert (user.full_name, user.email, user.phone, user.password_hash) == (None, None, None, None)
    assert user.status == "deleted"
    assert user.marketing_opt_in is False
    tokens = (await db.execute(select(RefreshToken).where(RefreshToken.user_id == user_id))).scalars().all()
    assert tokens and all(t.revoked_at is not None for t in tokens)
    assert (await db.execute(select(Address).where(Address.user_id == user_id))).first() is None

    assert (await client.get(ME, headers=headers)).status_code == 401
    refresh = await client.post("/api/v1/auth/refresh", json={"refresh_token": session["refresh_token"]})
    assert refresh.status_code == 401


async def test_first_address_becomes_default_and_phone_is_normalized(
    client: AsyncClient, db: AsyncSession,
) -> None:
    user = await make_customer(db)
    area_id = (await make_locations(db))["inside_area"]
    res = await client.post(ADDR, json=_address(area_id), headers=headers_for(user))
    assert res.status_code == 201
    data = res.json()["data"]
    assert data["is_default"] is True
    assert data["phone"] == "+8801712345678"
    assert data["area_id"] == area_id
    assert data["landmark"] == "Near mosque"


async def test_new_default_address_clears_previous_default(client: AsyncClient, db: AsyncSession) -> None:
    user = await make_customer(db)
    areas = await make_locations(db)
    headers = headers_for(user)
    first = (await client.post(ADDR, json=_address(areas["inside_area"]), headers=headers)).json()["data"]
    second = (await client.post(ADDR, json=_address(areas["outside_area"], label="Office"),
                                headers=headers)).json()["data"]
    assert second["is_default"] is False

    third = await client.post(ADDR, json=_address(areas["outside_area"], label="Mom", is_default=True),
                              headers=headers)
    assert third.json()["data"]["is_default"] is True

    listed = (await client.get(ADDR, headers=headers)).json()["data"]
    assert [a["label"] for a in listed] == ["Mom", "Home", "Office"]
    assert [a["is_default"] for a in listed] == [True, False, False]
    assert {a["id"] for a in listed} == {first["id"], second["id"], third.json()["data"]["id"]}


async def test_list_addresses_only_returns_own(client: AsyncClient, db: AsyncSession) -> None:
    owner = await make_customer(db)
    other = await make_customer(db, phone=OTHER_PHONE)
    area_id = (await make_locations(db))["inside_area"]
    await client.post(ADDR, json=_address(area_id), headers=headers_for(owner))
    res = await client.get(ADDR, headers=headers_for(other))
    assert res.status_code == 200
    assert res.json()["data"] == []


async def test_add_address_rejects_unknown_area(client: AsyncClient, db: AsyncSession) -> None:
    user = await make_customer(db)
    res = await client.post(ADDR, json=_address(999_999), headers=headers_for(user))
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "INVALID_AREA"


async def test_add_address_validation_errors(client: AsyncClient, db: AsyncSession) -> None:
    user = await make_customer(db)
    area_id = (await make_locations(db))["inside_area"]
    bad_bodies = [
        _address(area_id, recipient_name="A"),
        _address(area_id, phone="123"),
        _address(area_id, address_line="abc"),
        _address(area_id, label="x" * 31),
        {"recipient_name": "Nusrat", "phone": "01712345678", "address_line": "House 12"},
    ]
    for body in bad_bodies:
        res = await client.post(ADDR, json=body, headers=headers_for(user))
        assert res.status_code == 422, body
    assert (await client.get(ADDR, headers=headers_for(user))).json()["data"] == []


async def test_update_address_replaces_fields_and_can_take_default(
    client: AsyncClient, db: AsyncSession,
) -> None:
    user = await make_customer(db)
    areas = await make_locations(db)
    headers = headers_for(user)
    first = (await client.post(ADDR, json=_address(areas["inside_area"]), headers=headers)).json()["data"]
    second = (await client.post(ADDR, json=_address(areas["inside_area"], label="Office"),
                                headers=headers)).json()["data"]

    body = _address(areas["outside_area"], label="Work", phone="+880 1812-345678", landmark=None,
                    is_default=True)
    res = await client.put(f"{ADDR}/{second['id']}", json=body, headers=headers)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["label"] == "Work"
    assert data["phone"] == "+8801812345678"
    assert data["area_id"] == areas["outside_area"]
    assert data["landmark"] is None
    assert data["is_default"] is True

    listed = {a["id"]: a["is_default"] for a in (await client.get(ADDR, headers=headers)).json()["data"]}
    assert listed == {first["id"]: False, second["id"]: True}


async def _defaults(client: AsyncClient, headers: dict) -> dict[str, bool]:
    listed = (await client.get(ADDR, headers=headers)).json()["data"]
    return {a["label"]: a["is_default"] for a in listed}


async def test_only_address_stays_default_when_unset(client: AsyncClient, db: AsyncSession) -> None:
    headers = headers_for(await make_customer(db))
    area_id = (await make_locations(db))["inside_area"]
    first = (await client.post(ADDR, json=_address(area_id), headers=headers)).json()["data"]
    res = await client.put(f"{ADDR}/{first['id']}", json=_address(area_id, label="Flat"), headers=headers)
    assert res.status_code == 200
    assert res.json()["data"]["label"] == "Flat"
    assert res.json()["data"]["is_default"] is True


async def test_unsetting_default_hands_it_to_oldest_other_address(
    client: AsyncClient, db: AsyncSession,
) -> None:
    headers = headers_for(await make_customer(db))
    area_id = (await make_locations(db))["inside_area"]
    await client.post(ADDR, json=_address(area_id, label="Home"), headers=headers)
    await client.post(ADDR, json=_address(area_id, label="Office"), headers=headers)
    mom = (await client.post(ADDR, json=_address(area_id, label="Mom", is_default=True),
                             headers=headers)).json()["data"]
    res = await client.put(f"{ADDR}/{mom['id']}", json=_address(area_id, label="Mom"), headers=headers)
    assert res.json()["data"]["is_default"] is False
    assert await _defaults(client, headers) == {"Home": True, "Office": False, "Mom": False}


async def test_deleting_default_promotes_oldest_remaining_address(
    client: AsyncClient, db: AsyncSession,
) -> None:
    headers = headers_for(await make_customer(db))
    area_id = (await make_locations(db))["inside_area"]
    home = (await client.post(ADDR, json=_address(area_id, label="Home"), headers=headers)).json()["data"]
    await client.post(ADDR, json=_address(area_id, label="Office"), headers=headers)
    await client.post(ADDR, json=_address(area_id, label="Mom"), headers=headers)
    assert (await client.delete(f"{ADDR}/{home['id']}", headers=headers)).status_code == 200
    assert await _defaults(client, headers) == {"Office": True, "Mom": False}


async def test_deleting_non_default_keeps_existing_default(client: AsyncClient, db: AsyncSession) -> None:
    headers = headers_for(await make_customer(db))
    area_id = (await make_locations(db))["inside_area"]
    await client.post(ADDR, json=_address(area_id, label="Home"), headers=headers)
    office = (await client.post(ADDR, json=_address(area_id, label="Office"), headers=headers)).json()["data"]
    await client.delete(f"{ADDR}/{office['id']}", headers=headers)
    assert await _defaults(client, headers) == {"Home": True}


async def test_update_address_errors(client: AsyncClient, db: AsyncSession) -> None:
    owner = await make_customer(db)
    other = await make_customer(db, phone=OTHER_PHONE)
    area_id = (await make_locations(db))["inside_area"]
    addr = (await client.post(ADDR, json=_address(area_id), headers=headers_for(owner))).json()["data"]
    url = f"{ADDR}/{addr['id']}"

    stolen = await client.put(url, json=_address(area_id, label="Hacked"), headers=headers_for(other))
    assert stolen.status_code == 404
    missing = await client.put(f"{ADDR}/999999", json=_address(area_id), headers=headers_for(owner))
    assert missing.status_code == 404
    bad_area = await client.put(url, json=_address(999_999), headers=headers_for(owner))
    assert bad_area.json()["error"]["code"] == "INVALID_AREA"
    invalid = await client.put(url, json=_address(area_id, recipient_name=""), headers=headers_for(owner))
    assert invalid.status_code == 422

    listed = (await client.get(ADDR, headers=headers_for(owner))).json()["data"]
    assert listed[0]["label"] == "Home"
    assert listed[0]["area_id"] == area_id


async def test_delete_address(client: AsyncClient, db: AsyncSession) -> None:
    owner = await make_customer(db)
    other = await make_customer(db, phone=OTHER_PHONE)
    area_id = (await make_locations(db))["inside_area"]
    addr = (await client.post(ADDR, json=_address(area_id), headers=headers_for(owner))).json()["data"]
    url = f"{ADDR}/{addr['id']}"

    assert (await client.delete(url, headers=headers_for(other))).status_code == 404
    assert len((await client.get(ADDR, headers=headers_for(owner))).json()["data"]) == 1

    res = await client.delete(url, headers=headers_for(owner))
    assert res.status_code == 200
    assert res.json()["success"] is True
    assert (await client.get(ADDR, headers=headers_for(owner))).json()["data"] == []
    assert (await client.delete(url, headers=headers_for(owner))).status_code == 404
