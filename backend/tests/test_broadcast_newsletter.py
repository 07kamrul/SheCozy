"""Admin broadcast notifications and newsletter subscriber list."""

from urllib.parse import urlsplit

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.tasks import drain
from app.modules.content.models import NewsletterSubscriber
from app.modules.notifications import broadcast, providers
from app.modules.notifications.models import DeviceToken, Notification
from app.modules.notifications.providers import SENT_MESSAGES
from app.modules.users.models import AuditLog
from app.modules.users.permissions import DEFAULT_ROLES, PERMISSIONS
from tests.factories import headers_for, make_catalog, make_customer, make_locations, make_staff
from tests.factories_extra import make_order

API = "/api/v1/admin"
BROADCAST = f"{API}/notifications/broadcast"


def _body(**overrides: object) -> dict:
    return {
        "title": "Eid sale",
        "body": "Up to 50% off",
        "link_url": "/collections/eid",
        "audience": "all",
        "channels": ["in_app"],
        **overrides,
    }


async def _sender(db: AsyncSession) -> dict[str, str]:
    return headers_for(await make_staff(db, ["notifications.send"]))


def test_notifications_send_permission_is_granted_to_admin_roles() -> None:
    assert "notifications.send" in PERMISSIONS
    assert "notifications.send" in DEFAULT_ROLES["super_admin"]
    assert "notifications.send" in DEFAULT_ROLES["admin"]
    holders = {name for name, codes in DEFAULT_ROLES.items() if "notifications.send" in codes}
    assert holders == {"super_admin", "admin"}


async def test_broadcast_to_all_customers_creates_in_app_notifications(
    client: AsyncClient, db: AsyncSession
) -> None:
    # Arrange
    a = await make_customer(db, "+8801711111111")
    b = await make_customer(db, "+8801722222222")
    headers = await _sender(db)

    # Act
    res = await client.post(BROADCAST, headers=headers, json=_body())

    # Assert
    assert res.status_code == 200
    assert res.json()["data"] == {"recipients": 2}
    rows = (await db.execute(select(Notification))).scalars().all()
    assert {r.user_id for r in rows} == {a.id, b.id}
    assert rows[0].type == "broadcast" and rows[0].title == "Eid sale"
    assert rows[0].data["link_url"] == "/collections/eid"
    audit = (
        await db.execute(select(AuditLog).where(AuditLog.action == "notifications.broadcast"))
    ).scalar_one()
    assert audit.after["recipients"] == 2
    customer_feed = (await client.get("/api/v1/me/notifications", headers=headers_for(a))).json()
    assert customer_feed["data"][0]["title"] == "Eid sale"


async def test_broadcast_to_customers_with_orders_only(client: AsyncClient, db: AsyncSession) -> None:
    locations = await make_locations(db)
    catalog = await make_catalog(db)
    buyer = await make_customer(db, "+8801711111111")
    await make_customer(db, "+8801722222222")
    await make_order(db, locations=locations, variant=catalog["variant"], user_id=buyer.id)
    headers = await _sender(db)

    res = await client.post(BROADCAST, headers=headers, json=_body(audience="customers_with_orders"))

    assert res.json()["data"] == {"recipients": 1}
    rows = (await db.execute(select(Notification.user_id))).scalars().all()
    assert rows == [buyer.id]


async def test_broadcast_to_user_ids_ignores_staff_and_unknown_ids(
    client: AsyncClient, db: AsyncSession
) -> None:
    target = await make_customer(db, "+8801711111111")
    await make_customer(db, "+8801722222222")
    staff = await make_staff(db, ["notifications.send"])

    res = await client.post(
        BROADCAST,
        headers=headers_for(staff),
        json=_body(audience="user_ids", user_ids=[target.id, staff.id, 99999]),
    )

    assert res.json()["data"] == {"recipients": 1}


async def test_broadcast_push_goes_to_registered_devices(client: AsyncClient, db: AsyncSession) -> None:
    customer = await make_customer(db)
    db.add(DeviceToken(user_id=customer.id, token="device-token-123456", platform="android"))
    await db.commit()
    headers = await _sender(db)

    res = await client.post(BROADCAST, headers=headers, json=_body(channels=["push"]))
    await drain()

    assert res.json()["data"] == {"recipients": 1}
    pushes = [m for m in SENT_MESSAGES if m["channel"] == "push"]
    assert pushes == [{"channel": "push", "to": "device-token-123456", "body": "Up to 50% off"}]
    assert (await db.execute(select(Notification))).first() is None  # in_app not requested


@pytest.mark.parametrize(
    "overrides",
    [
        {"title": ""},
        {"body": "x" * 501},
        {"channels": []},
        {"channels": ["sms"]},
        {"audience": "everyone"},
        {"audience": "user_ids"},
        {"audience": "all", "user_ids": [1]},
        {"audience": "user_ids", "user_ids": list(range(1, 1002))},
        {"link_url": "javascript:alert(1)"},
        {"link_url": "//evil.example.com"},
        {"link_url": "http://insecure.example.com"},
        {"link_url": "https://evil.example/phish"},
        {"link_url": "https://shecozy.com.evil.example/x"},
        {"link_url": "/\\evil.com"},
        {"link_url": "/shop\\..\\x"},
    ],
)
async def test_broadcast_validates_body(client: AsyncClient, db: AsyncSession, overrides: dict) -> None:
    headers = await _sender(db)

    res = await client.post(BROADCAST, headers=headers, json=_body(**overrides))

    assert res.status_code == 422


async def test_broadcast_accepts_https_link_and_no_link(client: AsyncClient, db: AsyncSession) -> None:
    await make_customer(db)
    headers = await _sender(db)

    site_host = urlsplit(get_settings().site_url).hostname
    with_https = await client.post(BROADCAST, headers=headers, json=_body(link_url=f"https://{site_host}/x"))
    without = await client.post(BROADCAST, headers=headers, json=_body(link_url=None))

    assert with_https.status_code == 200 and without.status_code == 200


@pytest.mark.parametrize("link", ["/shop", "https://www.shecozy.com/x", "https://shecozy.com/x"])
async def test_broadcast_accepts_relative_and_site_host_links(
    client: AsyncClient, db: AsyncSession, monkeypatch: pytest.MonkeyPatch, link: str
) -> None:
    monkeypatch.setattr(get_settings(), "site_url", "https://shecozy.com")
    headers = await _sender(db)

    res = await client.post(BROADCAST, headers=headers, json=_body(link_url=link))

    assert res.status_code == 200


async def test_broadcast_push_is_enqueued_in_chunks(
    client: AsyncClient, db: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Arrange
    chunk = broadcast.PUSH_CHUNK_SIZE
    total = chunk * 2 + 1
    monkeypatch.setattr(broadcast, "_target_user_ids", _fake_ids(total))
    calls: list[dict] = []
    monkeypatch.setattr(broadcast, "enqueue", lambda name, **kw: calls.append({"name": name, **kw}))
    headers = await _sender(db)

    # Act
    res = await client.post(BROADCAST, headers=headers, json=_body(channels=["push"]))

    # Assert
    assert res.json()["data"] == {"recipients": total}
    assert [len(c["user_ids"]) for c in calls] == [chunk, chunk, 1]
    assert [i for c in calls for i in c["user_ids"]] == list(range(1, total + 1))


def _fake_ids(total: int):
    async def _ids(db: AsyncSession, body: object) -> list[int]:
        return list(range(1, total + 1))

    return _ids


async def test_console_push_outbox_is_bounded_outside_test_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "env", "local")
    before = len(SENT_MESSAGES)

    await providers.ConsolePush().send("tok", "t", "b", {})

    assert len(SENT_MESSAGES) == before  # not recorded outside tests


async def test_broadcast_requires_notifications_send(client: AsyncClient, db: AsyncSession) -> None:
    headers = headers_for(await make_staff(db, ["notifications.write"]))

    assert (await client.post(BROADCAST, headers=headers, json=_body())).status_code == 403
    assert (await client.post(BROADCAST, json=_body())).status_code == 401


async def test_admin_newsletter_list_is_paged_newest_first_and_filterable(
    client: AsyncClient, db: AsyncSession
) -> None:
    # Arrange
    db.add_all([NewsletterSubscriber(email=f"user{i}@example.com") for i in range(3)])
    db.add(NewsletterSubscriber(email="vip@shop.com"))
    await db.commit()
    headers = headers_for(await make_staff(db, ["marketing.read"]))

    # Act
    page = (await client.get(f"{API}/newsletter", headers=headers, params={"limit": 2})).json()
    filtered = (await client.get(f"{API}/newsletter", headers=headers, params={"q": "vip"})).json()

    # Assert
    assert page["meta"]["total"] == 4
    assert [r["email"] for r in page["data"]] == ["vip@shop.com", "user2@example.com"]
    assert set(page["data"][0]) >= {"id", "email", "created_at"}
    assert [r["email"] for r in filtered["data"]] == ["vip@shop.com"]


async def test_admin_newsletter_list_requires_marketing_read(client: AsyncClient, db: AsyncSession) -> None:
    headers = headers_for(await make_staff(db, ["orders.read"]))

    assert (await client.get(f"{API}/newsletter", headers=headers)).status_code == 403
