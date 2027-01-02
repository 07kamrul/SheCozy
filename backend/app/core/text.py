"""Text helpers: slugs, HTML sanitization and Bangla digits."""

import re
import secrets
import unicodedata

import nh3

_ALLOWED_TAGS = {
    "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "h2", "h3", "h4",
    "blockquote", "a", "img", "table", "thead", "tbody", "tr", "th", "td", "span",
}
_ALLOWED_ATTRS = {"a": {"href", "title"}, "img": {"src", "alt", "width", "height"}, "*": {"class"}}
_BANGLA_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def slugify(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    return slug or secrets.token_hex(4)


def sanitize_html(html: str | None) -> str | None:
    if html is None:
        return None
    return nh3.clean(html, tags=_ALLOWED_TAGS, attributes=_ALLOWED_ATTRS, link_rel="noopener noreferrer")


def bangla_digits(value: object) -> str:
    """The same text with Bangla digits: 1,250 becomes ১,২৫০."""
    return str(value).translate(_BANGLA_DIGITS)
