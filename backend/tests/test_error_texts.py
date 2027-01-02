"""Every error that a shopper can meet has Bangla words next to the English ones."""

import ast
import importlib
import unicodedata
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from pathlib import Path
from string import Formatter

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel

import app.main  # noqa: F401 - loads every module, and with them every kind of error
from app.core.error_texts import BY_CODE, BY_MESSAGE, bangla_error
from app.core.errors import AppError, Conflict, NotFound, register_exception_handlers

APP = Path(__file__).parents[1] / "app"
# What only staff, couriers and payment gateways are told. The admin is in English.
STAFF_FILES = (
    "core/crud.py",
    "core/storage.py",
    "modules/catalog/admin_router.py",
    "modules/catalog/admin_service.py",
    "modules/catalog/bundle_upload.py",
    "modules/catalog/copied_content.py",
    "modules/notifications/providers.py",
    "modules/purchasing/",
    "modules/reports/",
    "modules/shipping/couriers.py",
    "modules/shipping/router.py",
    "modules/shipping/service.py",
    "modules/staff/",
)
STAFF_CODES = {
    "ANSWER_REQUIRED",
    "BAD_IPN",
    "BAD_RETURN_STATUS",
    "DUPLICATE_TXN",
    "INSUFFICIENT_STOCK",
    "INVALID_MOVEMENT",
    "INVALID_QUANTITY",
    "INVALID_SETTING",
    "INVALID_TRANSITION",
    "ORDER_SHIPPED",
    "PAYMENT_PENDING",
    "RETURN_RESOLD",
    "STOCK_INCONSISTENT",
    "ZONE_CHANGED",
}
STAFF_MESSAGES = {
    "Affiliate application not found",
    "Applicant account no longer exists",
    "Application is already approved",
    "Campaign not found",
    "No stock record for this variant",
    "Not found",
    "Question not found",
    "Refunding requires the returns.refund permission",
    "Review not found",
    "Setting not found",
    "Staff access required",
    "You do not have permission for this action",
}


@dataclass(frozen=True)
class RaiseSite:
    place: str
    code: str
    messages: tuple[str, ...]
    details: frozenset[str] | None  # None when they are put together elsewhere

    @property
    def texts(self) -> list[str]:
        return [BY_MESSAGE.get(message) or BY_CODE.get(self.code, "") for message in self.messages]


def _kinds(base: type[AppError] = AppError) -> dict[str, type[AppError]]:
    found = {base.__name__: base}
    for kind in base.__subclasses__():
        found |= _kinds(kind)
    return found


def _messages(node: ast.expr, module: str) -> Iterator[str]:
    """The texts that an argument can be. One that is put together at runtime is given as its source."""
    match node:
        case ast.Constant(value=str(text)):
            yield text
        case ast.IfExp():
            yield from _messages(node.body, module)
            yield from _messages(node.orelse, module)
        case ast.Name(id=name) if name.isupper():
            yield getattr(importlib.import_module(module), name)
        case _:
            yield ast.unparse(node)


def _code(call: ast.Call, kind: type[AppError]) -> str:
    given = [k.value for k in call.keywords if k.arg == "code"] or call.args[1:2]
    return given[0].value if given and isinstance(given[0], ast.Constant) else kind.code


def _details(call: ast.Call) -> frozenset[str] | None:
    given = [k.value for k in call.keywords if k.arg == "details"]
    if not given:
        return frozenset()
    if not isinstance(given[0], ast.Dict):
        return None
    return frozenset(ast.literal_eval(key) for key in given[0].keys if key)


def _blanks(text: str) -> set[str]:
    return {name for _, name, _, _ in Formatter().parse(text) if name}


def _raise_sites() -> Iterator[RaiseSite]:
    kinds = _kinds()
    for path in sorted(APP.rglob("*.py")):
        place = path.relative_to(APP).as_posix()
        module = f"app.{place.removesuffix('.py').replace('/', '.')}"
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in kinds:
                yield RaiseSite(
                    f"{place}:{node.lineno}",
                    _code(node, kinds[node.func.id]),
                    tuple(_messages(node.args[0], module)),
                    _details(node),
                )


def _is_for_shoppers(site: RaiseSite) -> bool:
    if site.place.startswith(STAFF_FILES) or site.code in STAFF_CODES:
        return False
    if site.messages == ("message",) and site.code == "CONFLICT":  # a blog post that staff save
        return False
    if site.messages == ("exc.message",):  # the same error again, with the order it is about
        return False
    return not STAFF_MESSAGES.issuperset(site.messages)


def test_every_error_for_shoppers_has_bangla_words() -> None:
    sites = [site for site in _raise_sites() if _is_for_shoppers(site)]

    untranslated = [
        site for site in sites if site.code not in BY_CODE and not BY_MESSAGE.keys() >= set(site.messages)
    ]

    assert len(sites) > 80  # the scan found them
    assert untranslated == []


def test_every_text_is_written_in_clean_bangla() -> None:
    for text in [*BY_CODE.values(), *BY_MESSAGE.values()]:
        assert text == unicodedata.normalize("NFC", text).strip()
        assert any("\u0980" <= letter <= "\u09ff" for letter in text), text
        assert text[-1] in "।?", text


def test_no_text_is_left_behind_when_its_error_goes() -> None:
    sites = list(_raise_sites())
    codes = {site.code for site in sites} | {"VALIDATION_ERROR", "INTERNAL_ERROR"}
    messages = {message for site in sites for message in site.messages}

    assert BY_CODE.keys() - codes == set()
    assert BY_MESSAGE.keys() - messages == set()


@pytest.mark.parametrize(
    ("code", "message", "details", "expected"),
    [
        ("QTY_LIMIT", "You can order at most 10 of one item", {"max": 10}, "একটি পণ্য সর্বোচ্চ ১০টি নেওয়া যায়।"),
        ("OUT_OF_STOCK", "Only 3 available", {"available": 3}, "স্টকে আর মাত্র ৩টি আছে।"),
        ("OUT_OF_STOCK", "This option is out of stock", {"available": 0}, "এই অপশনটি এখন স্টকে নেই।"),
        (
            "MIN_ORDER_NOT_MET",
            "Add items worth Tk 1,450 more to use this coupon",
            {"missing_amount": "1450.00"},
            "কুপনটি ব্যবহার করতে আরও ৳১,৪৫০-এর পণ্য নিন।",
        ),
        (
            "ORDER_CANCELLED",
            "Your order SC100042 was cancelled. Please order again if you still want these items.",
            {"order_code": "SC100042", "items": []},
            "আপনার অর্ডার SC100042 বাতিল হয়েছিল। পণ্যগুলো এখনো চাইলে আবার অর্ডার করুন।",
        ),
    ],
)
def test_counts_and_amounts_get_bangla_digits_but_codes_do_not(
    code: str, message: str, details: dict, expected: str
) -> None:
    assert bangla_error(code, message, details) == expected


def test_an_error_without_bangla_words_has_none() -> None:
    assert bangla_error("ROLE_PROTECTED", "The super_admin role is reserved", {}) is None


def test_a_text_is_dropped_when_a_word_for_it_is_missing() -> None:
    """Better the general text of the shop than a message with a hole in it."""
    assert bangla_error("QTY_LIMIT", "You can order at most 10 of one item", {}) is None


def test_every_blank_of_a_text_is_in_the_details_of_its_error() -> None:
    for_shoppers = [site for site in _raise_sites() if _is_for_shoppers(site)]
    sites = [(site, set().union(*map(_blanks, site.texts))) for site in for_shoppers]

    unfilled = [site for site, blanks in sites if site.details is not None and blanks - site.details]
    elsewhere = {site.code for site, blanks in sites if site.details is None and blanks}

    assert unfilled == []
    # Their details are checked in test_order_retries.
    assert elsewhere == {"ORDER_ALREADY_PLACED", "ORDER_ALREADY_SENT", "ORDER_CANCELLED"}


class _Body(BaseModel):
    qty: int


@pytest.fixture
async def failing() -> AsyncIterator[AsyncClient]:
    api = FastAPI()
    register_exception_handlers(api)

    @api.get("/missing")
    async def _missing() -> None:
        raise NotFound("Order not found")

    @api.get("/staff")
    async def _staff() -> None:
        raise Conflict("A role with this name already exists")

    @api.get("/broken")
    async def _broken() -> None:
        raise RuntimeError("secret")

    @api.post("/checked")
    async def _checked(body: _Body) -> None: ...

    transport = ASGITransport(app=api, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


async def test_the_answer_has_the_error_in_both_languages(failing: AsyncClient) -> None:
    error = (await failing.get("/missing")).json()["error"]

    assert error == {
        "code": "NOT_FOUND",
        "message": "Order not found",
        "message_bn": "অর্ডারটি পাওয়া যায়নি।",
        "details": {},
    }


async def test_an_error_for_staff_has_no_bangla(failing: AsyncClient) -> None:
    error = (await failing.get("/staff")).json()["error"]

    assert (error["message"], error["message_bn"]) == ("A role with this name already exists", None)


async def test_wrong_input_and_crashes_are_told_in_both_languages(failing: AsyncClient) -> None:
    wrong = (await failing.post("/checked", json={"qty": "two"})).json()["error"]
    crash = (await failing.get("/broken")).json()["error"]

    assert (wrong["message"], wrong["message_bn"]) == (
        "Invalid input",
        "কিছু তথ্য ঠিক নেই। দেখে আবার চেষ্টা করুন।",
    )
    assert crash["message_bn"] == "কোনো একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।"
    assert "secret" not in str(crash)
