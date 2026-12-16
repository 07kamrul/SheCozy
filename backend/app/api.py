"""Mount all module routers under /api/v1."""

from fastapi import APIRouter

from app.api_extra import EXTRA_ROUTERS

from app.modules.auth.router import admin_router as admin_auth_router
from app.modules.auth.router import router as auth_router
from app.modules.catalog import admin_router as catalog_admin
from app.modules.catalog.router import router as catalog_router
from app.modules.inventory.router import router as inventory_router
from app.modules.notifications.router import admin_router as notifications_admin_router
from app.modules.notifications.router import router as notifications_router
from app.modules.cart.router import router as cart_router
from app.modules.locations import router as locations
from app.modules.orders.admin_router import router as orders_admin_router
from app.modules.orders.returns_router import admin_router as returns_admin_router
from app.modules.orders.returns_router import router as returns_router
from app.modules.orders.router import router as orders_router
from app.modules.promotions.router import routers as promotions_routers
from app.modules.purchasing.router import routers as purchasing_routers
from app.modules.payments import router as payments
from app.modules.shipping import router as shipping
from app.modules.users.router import router as users_router

api_router = APIRouter()
root_router = APIRouter()

CORE_ROUTERS = (
    auth_router,
    admin_auth_router,
    notifications_router,
    notifications_admin_router,
    catalog_router,
    catalog_admin.router,
    catalog_admin.brand_router,
    catalog_admin.attribute_router,
    catalog_admin.size_chart_router,
    inventory_router,
    locations.router,
    locations.zone_admin_router,
    users_router,
    cart_router,
    orders_router,
    orders_admin_router,
    returns_router,
    returns_admin_router,
    *promotions_routers,
    *purchasing_routers,
    payments.router,
    payments.admin_router,
    shipping.webhook_router,
    shipping.admin_router,
)

for r in (*CORE_ROUTERS, *EXTRA_ROUTERS):
    api_router.include_router(r)


@root_router.get("/healthz", include_in_schema=False)
async def healthz() -> dict[str, str]:
    return {"status": "ok"}
