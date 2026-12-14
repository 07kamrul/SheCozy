"""Import every model module so SQLAlchemy metadata (Alembic, tests) sees all tables."""

from app.core.db import Base
from app.modules.cart import models as cart_models
from app.modules.catalog import models as catalog_models
from app.modules.content import models as content_models
from app.modules.inventory import models as inventory_models
from app.modules.locations import models as location_models
from app.modules.notifications import models as notification_models
from app.modules.orders import models as order_models
from app.modules.promotions import models as promotion_models
from app.modules.users import models as user_models

__all__ = [
    "Base",
    "cart_models",
    "catalog_models",
    "content_models",
    "inventory_models",
    "location_models",
    "notification_models",
    "order_models",
    "promotion_models",
    "user_models",
]
