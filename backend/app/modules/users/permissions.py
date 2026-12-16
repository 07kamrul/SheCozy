"""Canonical permission codes and default role grants (see docs/11-admin-dashboard.md §1)."""

PERMISSIONS: tuple[str, ...] = (
    "dashboard.read",
    "products.read", "products.write",
    "catalog.write",
    "inventory.read", "inventory.write",
    "purchasing.read", "purchasing.write",
    "orders.read", "orders.write", "orders.update_status", "orders.risk",
    "shipping.read", "shipping.write",
    "payments.read", "payments.write",
    "returns.read", "returns.write", "returns.refund",
    "customers.read", "customers.write", "customers.view_phone",
    "reviews.moderate",
    "marketing.read", "marketing.write",
    "content.read", "content.write",
    "notifications.write", "notifications.send",
    "reports.read", "reports.finance",
    "finance.write",
    "settings.read", "settings.write",
    "users.read", "users.write",
    "audit.read",
)

_ALL = set(PERMISSIONS)
_READ_ALL = {p for p in PERMISSIONS if p.endswith(".read")}

DEFAULT_ROLES: dict[str, set[str]] = {
    "super_admin": _ALL,
    "admin": _ALL - {"users.write"},
    "order_manager": {
        "dashboard.read", "products.read", "inventory.read", "orders.read", "orders.write",
        "orders.update_status", "orders.risk", "shipping.read", "shipping.write", "payments.read",
        "returns.read", "returns.write", "customers.read", "customers.write", "customers.view_phone",
    },
    "inventory_manager": {
        "dashboard.read", "products.read", "products.write", "catalog.write", "inventory.read",
        "inventory.write", "purchasing.read", "purchasing.write", "orders.read", "returns.read",
    },
    "content_editor": {
        "products.read", "marketing.read", "marketing.write", "content.read", "content.write",
        "reviews.moderate", "notifications.write",
    },
    "support": {
        "dashboard.read", "products.read", "orders.read", "orders.write", "shipping.read",
        "returns.read", "returns.write", "customers.read", "customers.view_phone",
    },
    "accountant": _READ_ALL | {"reports.finance", "finance.write", "returns.refund", "payments.write"},
}
