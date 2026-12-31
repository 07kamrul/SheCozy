"""Payments: gateway adapters (mocked HTTP), callbacks/IPN, retries, COD fallback, admin tools, expiry."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx
import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import AppError, ProviderError
from app.modules.orders.models import Order, Payment
from app.modules.payments import providers, service
from app.modules.payments.providers import (
    BkashProvider,
    FakeProvider,
    InitContext,
    SslCommerzProvider,
    provider_for,
)
from tests.factories import headers_for, make_catalog, make_locations, make_staff
from tests.factories_extra import make_order

PHONE = "+8801711111111"
REF = "a" * 32
CTX = InitContext(reference=REF, order_code="SC1", amount=Decimal("720"), customer_name="Buyer",
                  phone=PHONE, email=None, address="House 1, Mirpur")


def _mock_http(monkeypatch, handler) -> list[httpx.Request]:
    """Route every httpx.AsyncClient created by the providers module through a mock transport."""
    calls: list[httpx.Request] = []
    real_client = httpx.AsyncClient

    def _record(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return handler(request)

    monkeypatch.setattr(providers.httpx, "AsyncClient",
                        lambda **kw: real_client(transport=httpx.MockTransport(_record), **kw))
    return calls


def _configure(monkeypatch, **values) -> None:
    s = get_settings()
    for key, value in values.items():
        monkeypatch.setattr(s, key, value)


async def _prepaid_order(db, method: str = "bkash", **kw) -> Order:
    loc, cat = await make_locations(db), await make_catalog(db)
    return await make_order(db, locations=loc, variant=cat["variant"], status="pending",
                            payment_method=method, payment_status="pending", **kw)


# ---------- providers ----------

async def test_provider_for_rejects_unknown_method():
    with pytest.raises(AppError) as exc:
        provider_for("paypal")
    assert exc.value.code == "INVALID_PAYMENT_METHOD"


async def test_provider_for_falls_back_to_fake_when_unconfigured_in_test(monkeypatch):
    _configure(monkeypatch, env="test", bkash_app_key=None, bkash_app_secret=None)
    assert isinstance(provider_for("bkash"), FakeProvider)


async def test_provider_for_disabled_when_unconfigured_in_production(monkeypatch):
    _configure(monkeypatch, env="production", sslcommerz_store_id=None, sslcommerz_store_password=None)
    with pytest.raises(AppError) as exc:
        provider_for("sslcommerz")
    assert exc.value.code == "PAYMENT_METHOD_DISABLED"


async def test_provider_for_returns_real_providers_when_configured(monkeypatch):
    _configure(monkeypatch, bkash_app_key="k", bkash_app_secret="s",
               sslcommerz_store_id="id", sslcommerz_store_password="pw")
    assert isinstance(provider_for("bkash"), BkashProvider)
    assert isinstance(provider_for("sslcommerz"), SslCommerzProvider)


async def test_fake_provider_verify_failure():
    result = await FakeProvider().verify(REF, None, {"result": "failed"})
    assert result.success is False and result.txn_id is None


def _bkash_handler(create=None, execute=None, status=None, token=None):
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/token/grant"):
            return httpx.Response(
                200, json=token if token is not None else {"id_token": "TOK", "expires_in": 3600}
            )
        if path.endswith("/create"):
            return httpx.Response(200, json=create or {})
        if path.endswith("/execute"):
            return httpx.Response(200, json=execute or {})
        if path.endswith("/payment/status"):
            return httpx.Response(200, json=status or {})
        return httpx.Response(404)
    return handler


async def test_bkash_initiate_returns_redirect_and_caches_token(monkeypatch):
    calls = _mock_http(monkeypatch, _bkash_handler(
        create={"statusCode": "0000", "bkashURL": "https://bkash/pay", "paymentID": "PID1"}))
    provider = BkashProvider()
    assert await provider.initiate(CTX) == ("https://bkash/pay", "PID1")
    assert await provider.initiate(CTX) == ("https://bkash/pay", "PID1")
    grants = [c for c in calls if c.url.path.endswith("/token/grant")]
    assert len(grants) == 1
    create = next(c for c in calls if c.url.path.endswith("/create"))
    assert create.headers["Authorization"] == "TOK"
    assert b'"payerReference":"01711111111"' in create.content.replace(b" ", b"")


async def test_bkash_initiate_raises_when_token_unavailable(monkeypatch):
    _mock_http(monkeypatch, _bkash_handler(token={"errorCode": "2001"}))
    with pytest.raises(ProviderError):
        await BkashProvider().initiate(CTX)


async def test_bkash_initiate_raises_on_create_failure(monkeypatch):
    _mock_http(monkeypatch, _bkash_handler(create={"statusCode": "2023"}))
    with pytest.raises(ProviderError):
        await BkashProvider().initiate(CTX)


async def test_bkash_verify_skips_network_when_callback_not_success(monkeypatch):
    calls = _mock_http(monkeypatch, _bkash_handler())
    result = await BkashProvider().verify(REF, "PID1", {"status": "cancel"})
    assert result.success is False and calls == []


async def test_bkash_verify_execute_completed(monkeypatch):
    _mock_http(monkeypatch, _bkash_handler(execute={
        "transactionStatus": "Completed", "merchantInvoiceNumber": REF, "trxID": "TRX1", "amount": "720.00"}))
    result = await BkashProvider().verify(REF, "PID1", {"status": "success"})
    assert result.success and result.txn_id == "TRX1" and result.amount == Decimal("720.00")


async def test_bkash_verify_falls_back_to_status_query(monkeypatch):
    calls = _mock_http(
        monkeypatch,
        _bkash_handler(
            execute={"statusCode": "2117"},
            status={
                "transactionStatus": "Completed",
                "merchantInvoiceNumber": REF,
                "trxID": "TRX2",
                "amount": "720",
            },
        ),
    )
    result = await BkashProvider().verify(REF, "PID1", {"status": "success"})
    assert result.success and result.txn_id == "TRX2"
    assert any(c.url.path.endswith("/payment/status") for c in calls)


async def test_bkash_verify_rejects_mismatched_invoice(monkeypatch):
    _mock_http(
        monkeypatch,
        _bkash_handler(
            execute={
                "transactionStatus": "Completed",
                "merchantInvoiceNumber": "other",
                "trxID": "TRX3",
                "amount": "720",
            }
        ),
    )
    result = await BkashProvider().verify(REF, "PID1", {"status": "success"})
    assert result.success is False and result.amount is None


def _ssl_handler(init=None, validate=None):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/gwprocess/v4/api.php"):
            return httpx.Response(200, json=init or {})
        return httpx.Response(200, json=validate or {})
    return handler


async def test_sslcommerz_initiate_success_uses_discreet_descriptor(monkeypatch):
    calls = _mock_http(monkeypatch, _ssl_handler(
        init={"status": "SUCCESS", "GatewayPageURL": "https://ssl/pay", "sessionkey": "SK"}))
    assert await SslCommerzProvider().initiate(CTX) == ("https://ssl/pay", "SK")
    body = calls[0].content.decode()
    assert "product_name=Apparel" in body and "cus_email=customer%40shecozy.com.bd" in body


async def test_sslcommerz_initiate_failure_raises(monkeypatch):
    _mock_http(monkeypatch, _ssl_handler(init={"status": "FAILED"}))
    with pytest.raises(ProviderError):
        await SslCommerzProvider().initiate(CTX)


async def test_sslcommerz_verify_without_val_id_fails_without_network(monkeypatch):
    calls = _mock_http(monkeypatch, _ssl_handler())
    assert (await SslCommerzProvider().verify(REF, None, {})).success is False
    assert calls == []


async def test_sslcommerz_verify_valid(monkeypatch):
    _mock_http(monkeypatch, _ssl_handler(validate={
        "status": "VALID", "tran_id": REF, "amount": "720.00", "bank_tran_id": "BANK1"}))
    result = await SslCommerzProvider().verify(REF, None, {"val_id": "V1"})
    assert result.success and result.txn_id == "BANK1" and result.amount == Decimal("720.00")


async def test_sslcommerz_verify_invalid_status(monkeypatch):
    _mock_http(monkeypatch, _ssl_handler(validate={"status": "INVALID_TRANSACTION", "tran_id": REF}))
    result = await SslCommerzProvider().verify(REF, None, {"val_id": "V1"})
    assert result.success is False and result.txn_id == "V1" and result.amount is None


def _no_connection(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("no route to host", request=request)


def _maintenance_page(request: httpx.Request) -> httpx.Response:
    return httpx.Response(503, text="<html>Down for maintenance</html>")


def _json_list(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json=["unexpected"])


BROKEN_GATEWAYS = [_no_connection, _maintenance_page, _json_list]


@pytest.mark.parametrize("provider", [BkashProvider, SslCommerzProvider])
@pytest.mark.parametrize("broken", BROKEN_GATEWAYS)
async def test_initiate_reports_a_gateway_that_does_not_work(monkeypatch, provider, broken):
    _mock_http(monkeypatch, broken)
    with pytest.raises(ProviderError):
        await provider().initiate(CTX)


@pytest.mark.parametrize("provider", [BkashProvider, SslCommerzProvider])
@pytest.mark.parametrize("broken", BROKEN_GATEWAYS)
async def test_verify_reports_a_gateway_that_does_not_work(monkeypatch, provider, broken):
    _mock_http(monkeypatch, broken)
    with pytest.raises(ProviderError):
        await provider().verify(REF, "PID1", {"status": "success", "val_id": "V1"})


# ---------- customer endpoints ----------

async def test_retry_payment_returns_redirect(client, db):
    order = await _prepaid_order(db)
    r = await client.post(f"/api/v1/payments/{order.code}/initiate", json={"phone": "01711111111"})
    assert r.status_code == 200, r.text
    assert "/payments/fake/" in r.json()["data"]["url"]


async def test_retry_payment_wrong_phone_is_not_found(client, db):
    order = await _prepaid_order(db)
    r = await client.post(f"/api/v1/payments/{order.code}/initiate", json={"phone": "01799999999"})
    assert r.status_code == 404


async def test_retry_payment_rejects_cod_paid_and_unpayable_orders(client, db):
    loc, cat = await make_locations(db), await make_catalog(db)
    body = {"phone": "01711111111"}
    cod = await make_order(db, locations=loc, variant=cat["variant"], status="pending")
    paid = await make_order(db, locations=loc, variant=cat["variant"], status="pending",
                            payment_method="bkash", payment_status="paid")
    shipped = await make_order(db, locations=loc, variant=cat["variant"], status="shipped",
                               payment_method="bkash", payment_status="pending")
    r_cod = await client.post(f"/api/v1/payments/{cod.code}/initiate", json=body)
    r_paid = await client.post(f"/api/v1/payments/{paid.code}/initiate", json=body)
    r_ship = await client.post(f"/api/v1/payments/{shipped.code}/initiate", json=body)
    assert r_cod.json()["error"]["code"] == "COD_ORDER"
    assert r_paid.json()["error"]["code"] == "ALREADY_PAID"
    assert r_ship.json()["error"]["code"] == "NOT_PAYABLE"


async def test_fallback_to_cod(client, db):
    order = await _prepaid_order(db)
    r = await client.post(f"/api/v1/payments/{order.code}/cod", json={"phone": "01711111111"})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["payment_method"] == "cod"


async def test_fallback_to_cod_rejected_when_paid(client, db):
    order = await _prepaid_order(db, method="bkash")
    order.payment_status = "paid"
    await db.commit()
    r = await client.post(f"/api/v1/payments/{order.code}/cod", json={"phone": "01711111111"})
    assert r.json()["error"]["code"] == "NOT_CHANGEABLE"


async def _initiated_ref(client, order) -> str:
    r = await client.post(f"/api/v1/payments/{order.code}/initiate", json={"phone": "01711111111"})
    return r.json()["data"]["url"].split("/fake/")[1].split("/")[0]


async def test_fake_complete_failure_marks_payment_failed(client, db):
    order = await _prepaid_order(db)
    ref = await _initiated_ref(client, order)
    r = await client.get(f"/api/v1/payments/fake/{ref}/complete", params={"result": "failed"})
    assert r.status_code == 303 and "status=failed" in r.headers["location"]
    payment = (await db.execute(select(Payment).where(Payment.provider_ref == ref))).scalar_one()
    assert payment.status == "failed"


@pytest.mark.parametrize("result", ["cancel", "fail"])
async def test_sslcommerz_cancel_or_fail_with_fake_gateway_does_not_mark_paid(client, db, result):
    order = await _prepaid_order(db, method="sslcommerz")
    ref = await _initiated_ref(client, order)
    r = await client.post(f"/api/v1/payments/sslcommerz/{result}?ref={ref}", data={"val_id": "V1"})
    assert r.status_code == 303 and "status=failed" in r.headers["location"]
    await db.refresh(order)
    assert order.payment_status != "paid"


async def test_fake_provider_accepts_gateway_success_status():
    result = await FakeProvider().verify(REF, None, {"status": "VALID"})
    assert result.success is True


async def test_fake_complete_is_idempotent(client, db):
    order = await _prepaid_order(db)
    ref = await _initiated_ref(client, order)
    first = await client.get(f"/api/v1/payments/fake/{ref}/complete")
    second = await client.get(f"/api/v1/payments/fake/{ref}/complete")
    assert first.headers["location"].endswith("/success") and second.headers["location"].endswith("/success")


async def test_fake_complete_hidden_outside_local(client, monkeypatch):
    _configure(monkeypatch, env="production")
    r = await client.get(f"/api/v1/payments/fake/{REF}/complete")
    assert r.status_code == 404


async def test_fake_complete_unknown_reference_is_not_found(client):
    r = await client.get(f"/api/v1/payments/fake/{REF}/complete")
    assert r.status_code == 404


async def test_bkash_callback_unknown_payment_redirects_unknown(client):
    r = await client.get("/api/v1/payments/bkash/callback", params={"paymentID": "nope", "status": "success"})
    assert r.status_code == 303 and "status=unknown" in r.headers["location"]
    r2 = await client.get("/api/v1/payments/bkash/callback")
    assert "status=unknown" in r2.headers["location"]


async def test_bkash_callback_completes_known_payment(client, db):
    order = await _prepaid_order(db)
    ref = await _initiated_ref(client, order)
    payment = (await db.execute(select(Payment).where(Payment.provider_ref == ref))).scalar_one()
    provider_id = payment.raw_response["provider_id"]
    r = await client.get("/api/v1/payments/bkash/callback",
                         params={"paymentID": provider_id, "status": "success"})
    assert r.status_code == 303 and r.headers["location"].endswith(f"/order/{order.code}/success")


async def test_sslcommerz_ipn_requires_reference(client):
    r = await client.post("/api/v1/payments/sslcommerz/ipn", data={"val_id": "V1"})
    assert r.json()["error"]["code"] == "BAD_IPN"


async def test_sslcommerz_ipn_completes_payment(client, db):
    order = await _prepaid_order(db, method="sslcommerz")
    ref = await _initiated_ref(client, order)
    r = await client.post("/api/v1/payments/sslcommerz/ipn", data={"tran_id": ref, "val_id": "V1"})
    assert r.status_code == 200, r.text
    await db.refresh(order)
    assert order.payment_status == "paid"


async def test_sslcommerz_cancel_return_marks_cancelled(client, db, monkeypatch):
    order = await _prepaid_order(db, method="sslcommerz")
    ref = await _initiated_ref(client, order)
    # Use the real adapter for verification; val_id is stripped on cancel so no HTTP happens.
    _configure(monkeypatch, sslcommerz_store_id="id", sslcommerz_store_password="pw")
    _mock_http(monkeypatch, _ssl_handler())
    r = await client.post(f"/api/v1/payments/sslcommerz/cancel?ref={ref}", data={"val_id": "V1"})
    assert r.status_code == 303 and "status=failed" in r.headers["location"]
    payment = (await db.execute(select(Payment).where(Payment.provider_ref == ref))).scalar_one()
    assert payment.status == "cancelled"


async def test_sslcommerz_success_return_redirects_to_success(client, db):
    order = await _prepaid_order(db, method="sslcommerz")
    ref = await _initiated_ref(client, order)
    r = await client.get("/api/v1/payments/sslcommerz/success", params={"ref": ref, "val_id": "V1"})
    assert r.headers["location"].endswith(f"/order/{order.code}/success")


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("bkash", "/bkash/callback?paymentID={provider_id}&status=success"),
        ("sslcommerz", "/sslcommerz/success?ref={ref}&val_id=V1"),
    ],
)
async def test_shopper_comes_back_to_the_shop_when_the_payment_cannot_be_checked(
    client, db, monkeypatch, method, path
):
    order = await _prepaid_order(db, method=method)
    ref = await _initiated_ref(client, order)
    payment = (await db.execute(select(Payment).where(Payment.provider_ref == ref))).scalar_one()
    url = path.format(ref=ref, provider_id=payment.raw_response["provider_id"])
    _configure(monkeypatch, bkash_app_key="k", bkash_app_secret="s",
               sslcommerz_store_id="id", sslcommerz_store_password="pw")
    _mock_http(monkeypatch, _no_connection)

    r = await client.get(f"/api/v1/payments{url}")

    assert r.status_code == 303, r.text
    assert r.headers["location"].endswith(f"/payment/result?code={order.code}&status=unknown")
    await db.refresh(payment)
    assert payment.status == "initiated"  # so a later notification can still complete it


async def test_sslcommerz_ipn_is_refused_while_the_payment_cannot_be_checked(client, db, monkeypatch):
    """The gateway sends a refused notification again later."""
    order = await _prepaid_order(db, method="sslcommerz")
    ref = await _initiated_ref(client, order)
    _configure(monkeypatch, sslcommerz_store_id="id", sslcommerz_store_password="pw")
    _mock_http(monkeypatch, _no_connection)

    r = await client.post("/api/v1/payments/sslcommerz/ipn", data={"tran_id": ref, "val_id": "V1"})

    assert r.status_code == 502
    assert r.json()["error"]["code"] == "PROVIDER_ERROR"


# ---------- service internals ----------

async def test_complete_flags_amount_mismatch(db, monkeypatch):
    order = await _prepaid_order(db)
    payment = Payment(order_id=order.id, method="bkash", amount=order.grand_total,
                      status="initiated", provider_ref=REF)
    db.add(payment)
    await db.commit()

    async def short_verify(self, reference, provider_id, params):
        return providers.VerifyResult(success=True, txn_id="T1", amount=Decimal("1"), raw={})

    monkeypatch.setattr(FakeProvider, "verify", short_verify)
    await service.complete(db, REF, {})
    await db.refresh(payment)
    await db.refresh(order)
    assert payment.status == "failed" and payment.raw_response["amount_mismatch"] is True
    assert order.payment_status == "pending"


async def test_expire_unpaid_cancels_stale_prepaid_orders(db):
    old = datetime.now(UTC) - timedelta(days=1)
    stale = await _prepaid_order(db, created_at=old)
    await service.expire_unpaid()
    await db.refresh(stale)
    assert stale.status == "cancelled"


# ---------- admin ----------

async def test_admin_record_and_list_payments(client, db):
    order = await _prepaid_order(db)
    h = headers_for(await make_staff(db, super_admin=True))
    part = await client.post(f"/api/v1/admin/orders/{order.code}/payments", headers=h,
                             json={"method": "cash", "amount": "100", "txn_id": "CASH1"})
    assert part.status_code == 201, part.text
    rest = await client.post(f"/api/v1/admin/orders/{order.code}/payments", headers=h,
                             json={"method": "bank", "amount": str(order.grand_total), "txn_id": "BANK9"})
    assert rest.status_code == 201
    await db.refresh(order)
    assert order.payment_status == "paid"
    listed = await client.get(
        "/api/v1/admin/payments", headers=h, params={"status": "succeeded", "method": "cash"}
    )
    assert listed.status_code == 200
    assert [p["provider_txn_id"] for p in listed.json()["data"]] == ["CASH1"]


async def test_admin_record_partial_payment(client, db):
    order = await _prepaid_order(db)
    h = headers_for(await make_staff(db, super_admin=True))
    await client.post(f"/api/v1/admin/orders/{order.code}/payments", headers=h,
                      json={"method": "cash", "amount": "10"})
    await db.refresh(order)
    assert order.payment_status == "partially_paid"


async def test_admin_duplicate_txn_conflicts(client, db):
    order = await _prepaid_order(db)
    h = headers_for(await make_staff(db, super_admin=True))
    body = {"method": "bkash", "amount": "10", "txn_id": "DUP1"}
    await client.post(f"/api/v1/admin/orders/{order.code}/payments", headers=h, json=body)
    r = await client.post(f"/api/v1/admin/orders/{order.code}/payments", headers=h, json=body)
    assert r.status_code == 409 and r.json()["error"]["code"] == "DUPLICATE_TXN"


async def test_admin_payments_requires_permission(client, db):
    h = headers_for(await make_staff(db, permissions=["orders.read"]))
    r = await client.get("/api/v1/admin/payments", headers=h)
    assert r.status_code == 403
