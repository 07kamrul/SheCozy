"""Audit trail for staff actions."""

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.users.models import AuditLog


def record_audit(
    db: AsyncSession,
    actor_id: int | None,
    action: str,
    entity_type: str,
    entity_id: Any,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
    note: str | None = None,
) -> None:
    """Add an audit row to the current unit of work (committed with the caller's transaction)."""
    db.add(
        AuditLog(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            before=before,
            after=after,
            note=note,
        )
    )
