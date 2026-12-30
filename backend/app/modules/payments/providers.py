"""Payment gateway adapters. A payment is only marked paid after a server-to-server verification."""

from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any, Protocol

import httpx
import structlog

from app.core.brand import STORE_DOMAIN
from app.core.cache import cache
from app.core.config import get_settings
from app.core.errors import AppError, ProviderError

log = structlog.get_logger()
TIMEOUT = httpx.Timeout(15.0)


@dataclass(frozen=True)
class InitContext:
    reference: str
    order_code: str
    amount: Decimal
    customer_name: str
    phone: str
    email: str | None
    address: str


@dataclass(frozen=True)
class VerifyResult:
    success: bool
    txn_id: str | None
    amount: Decimal | None
    raw: dict[str, Any] = field(default_factory=dict)


class PaymentProvider(Protocol):
    async def initiate(self, ctx: InitContext) -> tuple[str, str | None]:
        """Return (redirect_url, provider_side_id)."""

    async def verify(
        self, reference: str, provider_id: str | None, params: dict[str, Any]
    ) -> VerifyResult: ...


def _callback(path: str) -> str:
    s = get_settings()
    return f"{s.api_public_url.rstrip('/')}{s.api_prefix}/payments/{path}"


FAILED_STATUSES = frozenset({"cancel", "failed"})


class FakeProvider:
    """Local/test gateway: redirects straight to our own completion endpoint."""

    async def initiate(self, ctx: InitContext) -> tuple[str, str | None]:
        return _callback(f"fake/{ctx.reference}/complete"), f"FAKE-{ctx.reference[:8]}"

    async def verify(self, reference: str, provider_id: str | None, params: dict[str, Any]) -> VerifyResult:
        # Return routes signal cancel/fail via "status" (e.g. sslcommerz_return), not "result".
        ok = params.get("result", "success") == "success" and params.get("status") not in FAILED_STATUSES
        return VerifyResult(
            success=ok, txn_id=f"FAKETXN{reference[:10]}" if ok else None, amount=None, raw=params
        )


class BkashProvider:
    """bKash Tokenized Checkout (v1.2.0-beta)."""

    TOKEN_KEY = "bkash:id_token"

    async def _token(self, client: httpx.AsyncClient) -> str:
        if (cached := await cache.get(self.TOKEN_KEY)) is not None:
            return cached
        s = get_settings()
        resp = await client.post(
            f"{s.bkash_base_url}/tokenized/checkout/token/grant",
            json={"app_key": s.bkash_app_key, "app_secret": s.bkash_app_secret},
            headers={"username": s.bkash_username or "", "password": s.bkash_password or ""},
        )
        data = resp.json()
        token = data.get("id_token")
        if not token:
            raise ProviderError("bKash is temporarily unavailable. Please choose another payment method.")
        await cache.set(self.TOKEN_KEY, token, int(data.get("expires_in", 3600)) - 300)
        return token

    async def _headers(self, client: httpx.AsyncClient) -> dict[str, str]:
        return {"Authorization": await self._token(client), "X-APP-Key": get_settings().bkash_app_key or ""}

    async def initiate(self, ctx: InitContext) -> tuple[str, str | None]:
        s = get_settings()
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            resp = await client.post(
                f"{s.bkash_base_url}/tokenized/checkout/create",
                headers=await self._headers(client),
                json={
                    "mode": "0011",
                    "payerReference": ctx.phone.removeprefix("+88"),
                    "callbackURL": _callback("bkash/callback"),
                    "amount": f"{ctx.amount:.2f}",
                    "currency": "BDT",
                    "intent": "sale",
                    "merchantInvoiceNumber": ctx.reference,
                },
            )
        data = resp.json()
        if data.get("statusCode") != "0000" or not data.get("bkashURL"):
            log.warning("bkash_create_failed", status=data.get("statusCode"))
            raise ProviderError("Could not start bKash payment. Please try again or choose COD.")
        return data["bkashURL"], data["paymentID"]

    async def verify(self, reference: str, provider_id: str | None, params: dict[str, Any]) -> VerifyResult:
        if params.get("status") != "success" or not provider_id:
            return VerifyResult(success=False, txn_id=None, amount=None, raw=params)
        s = get_settings()
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            headers = await self._headers(client)
            resp = await client.post(f"{s.bkash_base_url}/tokenized/checkout/execute", headers=headers,
                                     json={"paymentID": provider_id})
            data = resp.json()
            if data.get("transactionStatus") != "Completed":
                resp = await client.post(
                    f"{s.bkash_base_url}/tokenized/checkout/payment/status",
                    headers=headers,
                    json={"paymentID": provider_id},
                )
                data = resp.json()
        ok = data.get("transactionStatus") == "Completed" and data.get("merchantInvoiceNumber") == reference
        return VerifyResult(
            success=ok, txn_id=data.get("trxID"), amount=Decimal(data["amount"]) if ok else None, raw=data
        )


class SslCommerzProvider:
    """SSLCommerz hosted checkout (cards, mobile wallets, net banking)."""

    async def initiate(self, ctx: InitContext) -> tuple[str, str | None]:
        s = get_settings()
        form = {
            "store_id": s.sslcommerz_store_id,
            "store_passwd": s.sslcommerz_store_password,
            "total_amount": f"{ctx.amount:.2f}",
            "currency": "BDT",
            "tran_id": ctx.reference,
            "success_url": _callback(f"sslcommerz/success?ref={ctx.reference}"),
            "fail_url": _callback(f"sslcommerz/fail?ref={ctx.reference}"),
            "cancel_url": _callback(f"sslcommerz/cancel?ref={ctx.reference}"),
            "ipn_url": _callback("sslcommerz/ipn"),
            "cus_name": ctx.customer_name,
            "cus_phone": ctx.phone,
            "cus_email": ctx.email or f"customer@{STORE_DOMAIN}",
            "cus_add1": ctx.address[:100],
            "cus_city": "Dhaka",
            "cus_country": "Bangladesh",
            "shipping_method": "NO",
            "num_of_item": 1,
            # Discreet descriptor — the gateway statement never names intimate products.
            "product_name": "Apparel",
            "product_category": "General",
            "product_profile": "general",
        }
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            resp = await client.post(f"{s.sslcommerz_base_url}/gwprocess/v4/api.php", data=form)
        data = resp.json()
        if data.get("status") != "SUCCESS" or not data.get("GatewayPageURL"):
            raise ProviderError("Could not start card payment. Please try again or choose COD.")
        return data["GatewayPageURL"], data.get("sessionkey")

    async def verify(self, reference: str, provider_id: str | None, params: dict[str, Any]) -> VerifyResult:
        val_id = params.get("val_id")
        if not val_id:
            return VerifyResult(success=False, txn_id=None, amount=None, raw=params)
        s = get_settings()
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            resp = await client.get(
                f"{s.sslcommerz_base_url}/validator/api/validationserverAPI.php",
                params={
                    "val_id": val_id,
                    "store_id": s.sslcommerz_store_id,
                    "store_passwd": s.sslcommerz_store_password,
                    "format": "json",
                },
            )
        data = resp.json()
        ok = data.get("status") in ("VALID", "VALIDATED") and data.get("tran_id") == reference
        amount = Decimal(str(data.get("amount"))) if ok else None
        return VerifyResult(success=ok, txn_id=data.get("bank_tran_id") or val_id, amount=amount, raw=data)


def provider_for(method: str) -> PaymentProvider:
    s = get_settings()
    configured = {
        "bkash": bool(s.bkash_app_key and s.bkash_app_secret),
        "sslcommerz": bool(s.sslcommerz_store_id and s.sslcommerz_store_password),
    }
    if method not in configured:
        raise AppError("Unsupported payment method", code="INVALID_PAYMENT_METHOD")
    if not configured[method]:
        if s.env in ("local", "test"):
            return FakeProvider()
        raise AppError("This payment method is not available right now", code="PAYMENT_METHOD_DISABLED")
    return BkashProvider() if method == "bkash" else SslCommerzProvider()
