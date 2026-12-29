"""Purchase order logic."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.audit import record_audit
from app.core.errors import Conflict, NotFound
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.models import ProductVariant
from app.modules.inventory.models import PurchaseOrder, PurchaseOrderItem
from app.modules.inventory.service import adjust
from app.modules.purchasing.schemas import POIn, ReceiveIn


async def _po(db: AsyncSession, po_id: int) -> PurchaseOrder:
    po = (
        await db.execute(
            select(PurchaseOrder).options(selectinload(PurchaseOrder.items)).where(PurchaseOrder.id == po_id)
        )
    ).scalar_one_or_none()
    if po is None:
        raise NotFound("Purchase order not found")
    return po


async def create_po(db: AsyncSession, body: POIn, actor_id: int | None) -> PurchaseOrder:
    po = PurchaseOrder(
        code="TMP",
        supplier_id=body.supplier_id,
        expected_at=body.expected_at,
        shipping_cost=body.shipping_cost,
        other_costs=body.other_costs,
        notes=body.notes,
        created_by=actor_id,
        status="draft",
    )
    po.items = [
        PurchaseOrderItem(variant_id=i.variant_id, qty_ordered=i.qty_ordered, unit_cost=i.unit_cost)
        for i in body.items
    ]
    db.add(po)
    await db.flush()
    po.code = f"PO{100000 + po.id}"
    record_audit(db, actor_id, "po_create", "purchase_order", po.code, after=body.model_dump(mode="json"))
    await db.commit()
    return await _po(db, po.id)


async def receive(db: AsyncSession, po_id: int, body: ReceiveIn, actor_id: int | None) -> PurchaseOrder:
    po = await _po(db, po_id)
    if po.status not in ("draft", "ordered", "partially_received"):
        raise Conflict(f"Cannot receive against a '{po.status}' purchase order", code="PO_NOT_RECEIVABLE")
    items = {i.id: i for i in po.items}
    for line in body.lines:
        item = items.get(line.item_id)
        if item is None:
            raise NotFound("PO item not found")
        if item.qty_received + line.qty_received > item.qty_ordered:
            raise Conflict("Received quantity would exceed ordered quantity", code="PO_QTY_EXCEEDS")
        if line.unit_cost is not None:
            item.unit_cost = line.unit_cost
        item.qty_received += line.qty_received
        variant = await db.get(ProductVariant, item.variant_id)
        if variant is not None and line.unit_cost:
            variant.cost_price = line.unit_cost
        await adjust(
            db,
            item.variant_id,
            line.qty_received,
            "purchase_receipt",
            f"PO {po.code}",
            "purchase_order",
            po.code,
            line.unit_cost,
            actor_id,
        )
    po.amount_paid += body.payment_amount
    received_all = all(i.qty_received >= i.qty_ordered for i in po.items)
    if received_all:
        po.status = "received"
    elif any(i.qty_received for i in po.items):
        po.status = "partially_received"
    record_audit(
        db,
        actor_id,
        "po_receive",
        "purchase_order",
        po.code,
        after={"lines": [line.model_dump(mode="json") for line in body.lines]},
    )
    await db.commit()
    await invalidate_catalog_cache()
    return await _po(db, po.id)
