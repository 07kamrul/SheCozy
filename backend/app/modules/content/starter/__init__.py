"""The shop's own starter texts and home page: what customers see until staff write their own in admin.

Used by app.seed for a new shop and by scripts.refresh_store for one that was loaded with copied content.
"""

from app.modules.content.starter.adding import (
    add_bangla_to_posts,
    add_faqs,
    add_pages,
    add_posts,
    not_added_before,
    page_values,
)
from app.modules.content.starter.faqs import FAQS
from app.modules.content.starter.home import WEB, WEB_HOME, add_web_home
from app.modules.content.starter.pages import PAGES
from app.modules.content.starter.posts import POSTS

__all__ = [
    "FAQS",
    "PAGES",
    "POSTS",
    "WEB",
    "WEB_HOME",
    "add_bangla_to_posts",
    "add_faqs",
    "add_pages",
    "add_posts",
    "add_web_home",
    "not_added_before",
    "page_values",
]
