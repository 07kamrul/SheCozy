"""The Bangla words for the errors that a shopper can meet.

The English ones are written where an error is raised. Each of those needs a text here, by its code, or by its
English message when several errors share a code. What only staff are told has none: the admin is in English.
Blanks such as {max} are filled from the details of the error.
"""

import re
from collections.abc import Mapping
from decimal import Decimal
from typing import Any, Final

import structlog

from app.core.text import bangla_digits

log = structlog.get_logger()

_SESSION_OVER = "সেশনের মেয়াদ শেষ হয়ে গেছে। আবার সাইন ইন করুন।"
_PAYMENT_TYPE_OFF = "এই পেমেন্ট পদ্ধতি এখন চালু নেই। অন্যটি বেছে নিন।"
_WRONG_AREA = "সঠিক ডেলিভারি এলাকা বেছে নিন।"

BY_CODE: Final[Mapping[str, str]] = {
    # Any page
    "INTERNAL_ERROR": "কোনো একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।",
    "TOO_MANY_REQUESTS": "অল্প সময়ে অনেকবার চেষ্টা করা হয়েছে। একটু পরে আবার চেষ্টা করুন।",
    "VALIDATION_ERROR": "কিছু তথ্য ঠিক নেই। দেখে আবার চেষ্টা করুন।",
    # Signing in
    "ACCOUNT_EXISTS": "এই মোবাইল নম্বর বা ইমেইলে আগে থেকেই একটি অ্যাকাউন্ট আছে।",
    "ACCOUNT_INACTIVE": "এই অ্যাকাউন্টটি এখন সক্রিয় নেই। আমাদের সঙ্গে যোগাযোগ করুন।",
    "ACCOUNT_NOT_FOUND": "এই মোবাইল নম্বরে কোনো অ্যাকাউন্ট পাওয়া যায়নি।",
    "INVALID_CREDENTIALS": "মোবাইল নম্বর, ইমেইল বা পাসওয়ার্ড ঠিক নয়।",
    "INVALID_PHONE": "সঠিক মোবাইল নম্বর লিখুন (01XXXXXXXXX)।",
    "OTP_EXPIRED": "কোডের মেয়াদ শেষ হয়ে গেছে। নতুন কোড নিন।",
    "OTP_INVALID": "কোডটি ঠিক নয়।",
    "OTP_LOCKED": "অনেকবার ভুল কোড দেওয়া হয়েছে। নতুন কোড নিন।",
    "REFRESH_EXPIRED": _SESSION_OVER,
    "REFRESH_INVALID": _SESSION_OVER,
    "REFRESH_MISSING": _SESSION_OVER,
    "REFRESH_REUSED": _SESSION_OVER,
    "SOCIAL_EMAIL_IN_USE": "এই ইমেইলে আগে থেকেই একটি অ্যাকাউন্ট আছে। মোবাইল নম্বর দিয়ে সাইন ইন করুন।",
    "SOCIAL_LOGIN_DISABLED": "এভাবে এখন সাইন ইন করা যাচ্ছে না।",
    "SOCIAL_NOT_ALLOWED": "এই অ্যাকাউন্টে এভাবে সাইন ইন করা যায় না।",
    "SOCIAL_TOKEN_INVALID": "আপনার সাইন ইন যাচাই করা যায়নি। আবার চেষ্টা করুন।",
    "TOKEN_EXPIRED": _SESSION_OVER,
    "TOKEN_INVALID": _SESSION_OVER,
    # Bag, wishlist and coupons
    "CART_EMPTY": "আপনার ব্যাগ খালি।",
    "COUPON_ALREADY_USED": "এই কুপন আপনি আগেই ব্যবহার করেছেন।",
    "COUPON_EXPIRED": "এই কুপনের মেয়াদ শেষ।",
    "COUPON_INVALID": "এই কুপন কোডটি ঠিক নয়।",
    "COUPON_LIMIT_REACHED": "এই কুপন ব্যবহারের সীমা শেষ হয়ে গেছে।",
    "COUPON_NOT_APPLICABLE": "আপনার ব্যাগের পণ্যে এই কুপন চলবে না।",
    "COUPON_NOT_STARTED": "এই কুপন এখনো চালু হয়নি।",
    "FIRST_ORDER_ONLY": "এই কুপন শুধু প্রথম অর্ডারের জন্য।",
    "INVALID_UPDATE": "পরিমাণ বা অপশন বেছে নিন।",
    "INVALID_VARIANT": "অপশনটি এই পণ্যের নয়। অন্য একটি বেছে নিন।",
    "ITEM_UNAVAILABLE": "কিছু পণ্য এখন আর পাওয়া যাচ্ছে না। আপনার ব্যাগ দেখে নিন।",
    "MIN_ORDER_NOT_MET": "কুপনটি ব্যবহার করতে আরও ৳{missing_amount}-এর পণ্য নিন।",
    "OUT_OF_STOCK": "স্টকে আর মাত্র {available}টি আছে।",
    "QTY_LIMIT": "একটি পণ্য সর্বোচ্চ {max}টি নেওয়া যায়।",
    "WISHLIST_FULL": "আপনার উইশলিস্ট ভরে গেছে। আগে কিছু পণ্য সরান।",
    # Ordering
    "AREA_NOT_SERVICED": "এই এলাকায় এখন ডেলিভারি দেওয়া হয় না।",
    "CUSTOMER_BLOCKED": "অর্ডারটি নেওয়া যায়নি। আমাদের সঙ্গে যোগাযোগ করুন।",
    "INVALID_AREA": _WRONG_AREA,
    "ORDER_ALREADY_PLACED": "আপনার অর্ডার {order_code} আগেই নেওয়া হয়েছে। কিছু বদলাতে চাইলে আমাদের সঙ্গে যোগাযোগ করুন।",
    "ORDER_ALREADY_SENT": "আপনার অর্ডার {order_code} আগেই পাঠানো হয়েছে। একই পণ্য আবার চাইলে নতুন করে অর্ডার করুন।",
    "ORDER_CANCELLED": "আপনার অর্ডার {order_code} বাতিল হয়েছিল। পণ্যগুলো এখনো চাইলে আবার অর্ডার করুন।",
    "OTP_REQUIRED": "অর্ডারটি করতে আপনার মোবাইল নম্বর যাচাই করুন।",
    "TOO_MANY_ORDERS": "এই নম্বর থেকে অনেকগুলো অর্ডার হয়েছে। আমাদের সঙ্গে যোগাযোগ করুন।",
    # Paying
    "ALREADY_PAID": "এই অর্ডারের পেমেন্ট আগেই হয়েছে।",
    "COD_ORDER": "এই অর্ডারটি ক্যাশ অন ডেলিভারিতে, অনলাইনে পেমেন্ট লাগবে না।",
    "INVALID_PAYMENT_METHOD": _PAYMENT_TYPE_OFF,
    "NOT_CHANGEABLE": "পেমেন্ট পদ্ধতি এখন আর বদলানো যাবে না।",
    "NOT_PAYABLE": "এই অর্ডারের পেমেন্ট এখন আর অনলাইনে করা যাবে না।",
    "PAYMENT_METHOD_DISABLED": _PAYMENT_TYPE_OFF,
    # After ordering
    "ALREADY_REVIEWED": "এই পণ্যের রিভিউ আপনি আগেই দিয়েছেন।",
    "NOT_CANCELLABLE": "এই অর্ডার এখন আর অনলাইনে বাতিল করা যাবে না। আমাদের সঙ্গে যোগাযোগ করুন।",
    "NOT_RETURNABLE": "স্বাস্থ্যগত কারণে প্যান্টি বা প্যান্টিসহ সেট ফেরত বা বদল করা যায় না।",
    "NOT_VERIFIED_PURCHASE": "পণ্যটি হাতে পাওয়ার পর রিভিউ দিতে পারবেন।",
    "ORDER_NOT_DELIVERED": "অর্ডারটি ডেলিভারি হওয়ার পর রিটার্ন বা এক্সচেঞ্জের অনুরোধ করা যাবে।",
    "PAID_ORDER": "পেমেন্ট হয়ে যাওয়া অর্ডার আমরা বাতিল করে টাকা ফেরত দিই। আমাদের সঙ্গে যোগাযোগ করুন।",
    "RETURN_ALREADY_OPEN": "এই পণ্যের একটি অনুরোধ আগেই করা আছে।",
    "RETURN_EMPTY": "অন্তত একটি পণ্য বেছে নিন।",
    "RETURN_QTY_TOO_HIGH": "যে কয়টি কিনেছেন, তার বেশি ফেরত দেওয়া যায় না। প্রতিটি একবারই ফেরত দেওয়া যায়।",
    "RETURN_WINDOW_PASSED": "ডেলিভারির {days} দিনের মধ্যে রিটার্নের অনুরোধ করতে হয়। সেই সময় পার হয়ে গেছে।",
    # Everything else
    "ALREADY_APPLIED": "আপনি আগেই আবেদন করেছেন।",
    "CODE_GENERATION_FAILED": "আবেদনটি নেওয়া যায়নি। আবার চেষ্টা করুন।",
    "CONTACT_REQUIRED": "মোবাইল নম্বর বা ইমেইল লিখুন।",
    "FILE_TOO_LARGE": "ছবিটি বেশি বড়। সর্বোচ্চ ৩ MB দেওয়া যায়।",
    "IMAGE_SEARCH_UNAVAILABLE": "ছবি দিয়ে খোঁজা এখন বন্ধ আছে। একটু পরে আবার চেষ্টা করুন।",
    "INVALID_IMAGE": "ছবিটি পড়া যায়নি। JPEG, PNG বা WebP ছবি দিন।",
    "NAME_REQUIRED": "প্রশ্ন করতে আপনার নাম লিখুন।",
    "UNSUPPORTED_MEDIA_TYPE": "JPEG, PNG বা WebP ছবি দিন।",
}

# A text here goes before the one of its code.
BY_MESSAGE: Final[Mapping[str, str]] = {
    "Please log in to continue": "চালিয়ে যেতে সাইন ইন করুন।",
    "Add items to your cart before applying a coupon": "কুপন ব্যবহারের আগে ব্যাগে পণ্য যোগ করুন।",
    "This item is out of stock": "পণ্যটি এখন স্টকে নেই।",
    "This option is out of stock": "এই অপশনটি এখন স্টকে নেই।",
    "Some items are out of stock or have limited quantity": "কিছু পণ্য স্টকে নেই বা কম আছে। আপনার ব্যাগ দেখে নিন।",
    "The uploaded file is empty": "ফাইলটি খালি। অন্য একটি ছবি দিন।",
    "Image dimensions are too large": "ছবিটির মাপ বেশি বড়। ছোট একটি ছবি দিন।",
    # Something that is not there
    "Address not found": "ঠিকানাটি পাওয়া যায়নি।",
    "Blog post not found": "লেখাটি পাওয়া যায়নি।",
    "Category not found": "ক্যাটাগরিটি পাওয়া যায়নি।",
    "Collection not found": "কালেকশনটি পাওয়া যায়নি।",
    "Item not found in cart": "পণ্যটি আপনার ব্যাগে নেই।",
    "No order matches this code and phone number": "এই অর্ডার নম্বর ও মোবাইল নম্বরে কোনো অর্ডার পাওয়া যায়নি।",
    "Order item not found on this order": "পণ্যটি এই অর্ডারে নেই।",
    "Order not found": "অর্ডারটি পাওয়া যায়নি।",
    "Page not found": "পৃষ্ঠাটি পাওয়া যায়নি।",
    "Payment not found": "পেমেন্টটি পাওয়া যায়নি।",
    "Product not found": "পণ্যটি পাওয়া যায়নি।",
    "Return request not found": "রিটার্নের অনুরোধটি পাওয়া যায়নি।",
    "The option you want instead does not exist": "বদলে যে অপশনটি চাইছেন, সেটি পাওয়া যায়নি।",
    "This product option is not available": "এই অপশনটি এখন পাওয়া যাচ্ছে না।",
    "Variant not found for this product": "এই পণ্যের অপশনটি পাওয়া যায়নি।",
    # A payment service that does not work
    "The payment service is not answering right now. Please try again or choose cash on delivery.": (
        "পেমেন্ট সেবা এখন সাড়া দিচ্ছে না। আবার চেষ্টা করুন, অথবা ক্যাশ অন ডেলিভারি বেছে নিন।"
    ),
    "bKash is temporarily unavailable. Please choose another payment method.": (
        "বিকাশ এখন সাময়িকভাবে বন্ধ আছে। অন্য পেমেন্ট পদ্ধতি বেছে নিন।"
    ),
    "Could not start bKash payment. Please try again or choose COD.": (
        "বিকাশ পেমেন্ট শুরু করা যায়নি। আবার চেষ্টা করুন, অথবা ক্যাশ অন ডেলিভারি বেছে নিন।"
    ),
    "Could not start card payment. Please try again or choose COD.": (
        "কার্ড পেমেন্ট শুরু করা যায়নি। আবার চেষ্টা করুন, অথবা ক্যাশ অন ডেলিভারি বেছে নিন।"
    ),
}

_BLANK = re.compile(r"\{(\w+)\}")
_MONEY = re.compile(r"\d+\.\d\d")  # how the API writes an amount


def _word(value: object) -> str:
    """A count or an amount in Bangla digits. The code of an order stays as it is."""
    if isinstance(value, int) or (isinstance(value, str) and _MONEY.fullmatch(value)):
        return bangla_digits(f"{Decimal(value):,.0f}")
    return str(value)


def bangla_error(code: str, message: str, details: Mapping[str, Any]) -> str | None:
    """What to tell a shopper who reads Bangla, or None when there are no words for it."""
    text = BY_MESSAGE.get(message) or BY_CODE.get(code)
    if text is None:
        return None
    missing = {name for name in _BLANK.findall(text) if name not in details}
    if missing:
        log.warning("error_text_without_details", code=code, missing=sorted(missing))
        return None
    return _BLANK.sub(lambda blank: _word(details[blank[1]]), text)
