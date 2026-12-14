"""Order status state machine (docs/12-workflows.md §2)."""

from types import MappingProxyType

TRANSITIONS: MappingProxyType[str, frozenset[str]] = MappingProxyType({
    "pending": frozenset({"confirmed", "on_hold", "cancelled"}),
    "on_hold": frozenset({"confirmed", "cancelled"}),
    "confirmed": frozenset({"processing", "on_hold", "cancelled"}),
    "processing": frozenset({"shipped", "cancelled"}),
    "shipped": frozenset({"delivered", "delivery_failed"}),
    "delivery_failed": frozenset({"shipped", "returned"}),
    "delivered": frozenset({"returned"}),
    "cancelled": frozenset(),
    "returned": frozenset(),
})

RESERVED_STATES = frozenset({"pending", "on_hold", "confirmed", "processing"})
CUSTOMER_CANCELLABLE = frozenset({"pending", "confirmed"})
ORDER_STATUSES = tuple(TRANSITIONS.keys())
NOTIFY_ON = MappingProxyType({
    "confirmed": "order_confirmed",
    "shipped": "order_shipped",
    "delivered": "order_delivered",
    "cancelled": "order_cancelled",
})


def can_transition(current: str, target: str) -> bool:
    return target in TRANSITIONS.get(current, frozenset())
