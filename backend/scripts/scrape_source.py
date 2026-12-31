"""What scripts.scrape_brashopbd knows about the shop it copies: address, pages, categories and colours."""

from __future__ import annotations

from typing import Any

Row = dict[str, Any]  # one scraped category, product, post..., as it goes into the JSON files

BASE_URL = "https://brashopbd.com"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
}

POLICY_PAGES = [
    ("return-policy", "Return Policy", "রিটার্ন পলিসি"),
    ("privacy-policy", "Privacy Policy", "প্রাইভেসি পলিসি"),
    ("terms", "Terms & Conditions", "শর্তাবলী"),
    ("support-policy", "Support Policy", "সাপোর্ট পলিসি"),
    ("about-us", "About Us", "আমাদের সম্পর্কে"),
]

# Known parent -> child category hierarchy on brashopbd.com
ALL_BRAS_SLUG = "all-type-bra"
BRA_SUBCATEGORY_SLUGS = {
    "padded-bra",
    "strapless-bra",
    "push-up-bra",
    "silicon-bra",
    "minimizer-bra",
    "sports-bra",
    "nursing-bra",
    "cotton-bra",
}

INVALID_CATEGORY_SLUGS = {"", "nav-element-list"}

CATEGORY_BN_MAP: dict[str, str] = {
    "all-type-bra": "সব ধরনের ব্রা",
    "padded-bra": "প্যাডেড ব্রা",
    "strapless-bra": "স্ট্র্যাপলেস ব্রা",
    "push-up-bra": "পুশ আপ ব্রা",
    "silicon-bra": "সিলিকন ব্রা",
    "minimizer-bra": "মিনিমাইজার ব্রা",
    "sports-bra": "স্পোর্টস ব্রা",
    "nursing-bra": "নার্সিং ব্রা",
    "cotton-bra": "কটন ব্রা",
    "bra-panty-set": "ব্রা প্যান্টি সেট",
    "panty": "প্যান্টি",
    "tops": "টপস",
    "nightwear": "নাইটওয়্যার",
    "intimate-outfit": "ইন্টিমেট আউটফিট",
    "shapewear": "শেপওয়্যার",
    "bikini-set": "বিকিনি সেট",
    "stocking": "স্টকিং",
    "body-suit": "বডি স্যুট",
    "accessories": "অ্যাক্সেসরিজ",
}

COLOR_WORDS = {
    "black", "white", "red", "pink", "blue", "skin", "nude", "purple",
    "green", "maroon", "grey", "gray", "beige", "navy", "yellow", "brown",
    "peach", "cream", "ash", "orange", "sky blue", "wine", "coffee",
}
