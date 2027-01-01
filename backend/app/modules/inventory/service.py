"""Stock ledger and reservations. All mutations lock inventory rows (SELECT … FOR UPDATE) in id order."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, Conflict, NotFound
from app.core.tasks import enqueue
from app.modules.inventory.models import InventoryLevel, StockMovement, Warehouse

MOVEMENT_TYPES = {
    "purchase_receipt", "sale", "return_restock", "damage", "adjustment",
    "count_correction", "opening", "transfer_in", "transfer_out",
}


@dataclass(frozen=True)
class StockLine:
    variant_id: int
    qty: int


async def default_warehouse_id(db: AsyncSession) -> int:
    wid = (
        await db.execute(select(Warehouse.id).order_by(Warehouse.is_default.desc(), Warehouse.id).limit(1))
    ).scalar_one_or_none()
    if wid is None:
        wh = Warehouse(code="MAIN", name="Main warehouse", is_default=True)
        db.add(wh)
        await db.flush()
        return wh.id
    return wid


async def available_map(db: AsyncSession, variant_ids: Iterable[int]) -> dict[int, int]:
    ids = list(set(variant_ids))
    if not ids:
        return {}
    rows = await db.execute(
        select(InventoryLevel.variant_id, func.sum(InventoryLevel.on_hand - InventoryLevel.reserved))
        .where(InventoryLevel.variant_id.in_(ids))
        .group_by(InventoryLevel.variant_id)
    )
    found = {vid: int(qty or 0) for vid, qty in rows.all()}
    return {vid: max(found.get(vid, 0), 0) for vid in ids}


async def locked_available(db: AsyncSession, variant_id: int) -> int:
    """Sellable stock of one variant. Its rows stay locked until the transaction ends."""
    rows = await db.execute(
        select(InventoryLevel.on_hand - InventoryLevel.reserved)
        .where(InventoryLevel.variant_id == variant_id)
        .order_by(InventoryLevel.warehouse_id)
        .with_for_update()
    )
    return max(sum(rows.scalars()), 0)


async def _locked_levels(
    db: AsyncSession, variant_ids: Sequence[int], warehouse_id: int
) -> dict[int, InventoryLevel]:
    rows = (
        await db.execute(
            select(InventoryLevel)
            .where(InventoryLevel.variant_id.in_(sorted(set(variant_ids))),
                   InventoryLevel.warehouse_id == warehouse_id)
            .order_by(InventoryLevel.variant_id)
            .with_for_update()
        )
    ).scalars().all()
    return {lvl.variant_id: lvl for lvl in rows}


def _merge(lines: Iterable[StockLine]) -> list[StockLine]:
    totals: dict[int, int] = {}
    for line in lines:
        totals[line.variant_id] = totals.get(line.variant_id, 0) + line.qty
    return [StockLine(v, q) for v, q in sorted(totals.items())]


async def reserve(db: AsyncSession, lines: Iterable[StockLine]) -> None:
    """Reserve stock for an order. Raises 409 OUT_OF_STOCK listing the short variants."""
    merged = _merge(lines)
    wid = await default_warehouse_id(db)
    levels = await _locked_levels(db, [line.variant_id for line in merged], wid)
    short = [
        line.variant_id for line in merged
        if line.variant_id not in levels or levels[line.variant_id].available < line.qty
    ]
    if short:
        raise Conflict("Some items are out of stock or have limited quantity", code="OUT_OF_STOCK",
                       details={"variant_ids": short})
    for line in merged:
        levels[line.variant_id].reserved += line.qty


async def release(db: AsyncSession, lines: Iterable[StockLine]) -> None:
    merged = _merge(lines)
    wid = await default_warehouse_id(db)
    levels = await _locked_levels(db, [line.variant_id for line in merged], wid)
    for line in merged:
        lvl = levels.get(line.variant_id)
        if lvl:
            lvl.reserved = max(lvl.reserved - line.qty, 0)


async def commit_sale(
    db: AsyncSession, lines: Iterable[StockLine], ref_id: str, actor_id: int | None
) -> None:
    """Order dispatched: deduct on-hand and the matching reservation."""
    merged = _merge(lines)
    wid = await default_warehouse_id(db)
    levels = await _locked_levels(db, [line.variant_id for line in merged], wid)
    for line in merged:
        lvl = levels.get(line.variant_id)
        if lvl is None or lvl.on_hand < line.qty:
            raise Conflict("Stock record is inconsistent for this order", code="STOCK_INCONSISTENT",
                           details={"variant_id": line.variant_id})
        lvl.reserved = max(lvl.reserved - line.qty, 0)
        lvl.on_hand -= line.qty
        db.add(StockMovement(variant_id=line.variant_id, warehouse_id=wid, qty_delta=-line.qty,
                             type="sale", ref_type="order", ref_id=ref_id, created_by=actor_id))


async def adjust(
    db: AsyncSession,
    variant_id: int,
    qty_delta: int,
    movement_type: str,
    reason: str | None = None,
    ref_type: str | None = None,
    ref_id: str | None = None,
    unit_cost: Decimal | None = None,
    actor_id: int | None = None,
) -> InventoryLevel:
    """Apply a signed stock change and append it to the ledger."""
    if movement_type not in MOVEMENT_TYPES:
        raise AppError(f"Unknown movement type '{movement_type}'", code="INVALID_MOVEMENT")
    if qty_delta == 0:
        raise AppError("Quantity change cannot be zero", code="INVALID_QUANTITY")
    wid = await default_warehouse_id(db)
    lvl = (await _locked_levels(db, [variant_id], wid)).get(variant_id)
    if lvl is None:
        lvl = InventoryLevel(variant_id=variant_id, warehouse_id=wid, on_hand=0, reserved=0)
        db.add(lvl)
        await db.flush()
    was_available = lvl.on_hand - lvl.reserved
    new_on_hand = lvl.on_hand + qty_delta
    if new_on_hand < lvl.reserved:
        raise Conflict("Not enough unreserved stock for this adjustment", code="INSUFFICIENT_STOCK",
                       details={"on_hand": lvl.on_hand, "reserved": lvl.reserved})
    lvl.on_hand = new_on_hand
    db.add(StockMovement(variant_id=variant_id, warehouse_id=wid, qty_delta=qty_delta, type=movement_type,
                         reason=reason, ref_type=ref_type, ref_id=ref_id, unit_cost=unit_cost,
                         created_by=actor_id))
    if was_available <= 0 < lvl.on_hand - lvl.reserved:
        enqueue("inventory.notify_back_in_stock", variant_id=variant_id)
    return lvl


async def get_level(db: AsyncSession, variant_id: int) -> InventoryLevel:
    wid = await default_warehouse_id(db)
    lvl = await db.get(InventoryLevel, {"variant_id": variant_id, "warehouse_id": wid})
    if lvl is None:
        raise NotFound("No stock record for this variant")
    return lvl
