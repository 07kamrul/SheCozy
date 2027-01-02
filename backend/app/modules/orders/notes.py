"""The notes that the shop itself writes into the history of an order, in both languages.

What staff or a customer typed is shown as it is.
"""

import re
from collections.abc import Mapping
from typing import Final, Literal

CHANGED_TO_CASH = "Changed to cash on delivery"
NOT_PAID_IN_TIME = "Payment not completed in time"


def paid_via(method: str) -> str:
    return f"Paid via {method}"


def return_note(code: str, step: Literal["received", "rejected"]) -> str:
    return f"Return {code} {step}"


_BANGLA: Final[Mapping[str, str]] = {
    CHANGED_TO_CASH: "ক্যাশ অন ডেলিভারি করা হয়েছে",
    NOT_PAID_IN_TIME: "সময়মতো পেমেন্ট করা হয়নি",
    paid_via("bkash"): "বিকাশে পেমেন্ট করা হয়েছে",
    paid_via("sslcommerz"): "অনলাইনে পেমেন্ট করা হয়েছে",
}
_RETURN_NOTE = re.compile(r"Return (SCR\d+) (received|rejected)")
_RETURN_STEPS: Final[Mapping[str, str]] = {
    "received": "-এর পণ্য আমরা হাতে পেয়েছি",
    "rejected": " গ্রহণ করা হয়নি",
}


def note_in_bangla(note: str | None) -> str | None:
    """A note of the shop in Bangla. None for every other one."""
    if note is None:
        return None
    if about_return := _RETURN_NOTE.fullmatch(note):
        code, step = about_return.groups()
        return f"রিটার্ন {code}{_RETURN_STEPS[step]}"
    return _BANGLA.get(note)
