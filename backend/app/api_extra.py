"""Routers for peripheral modules (content, reviews, staff admin, reports, search).

Kept separate from app/api.py so these modules can be developed independently.
Append routers to EXTRA_ROUTERS; app/api.py mounts them under /api/v1.
"""

from fastapi import APIRouter

from app.modules.content.router import routers as content_routers
from app.modules.reports.router import routers as report_routers
from app.modules.reviews.router import routers as review_routers
from app.modules.search.router import routers as search_routers
from app.modules.seo.router import routers as seo_routers
from app.modules.staff.router import routers as staff_routers

EXTRA_ROUTERS: list[APIRouter] = [
    *content_routers,
    *review_routers,
    *staff_routers,
    *report_routers,
    *search_routers,
    *seo_routers,
]
