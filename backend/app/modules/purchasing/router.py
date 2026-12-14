"""Purchasing: suppliers CRUD and purchase orders."""

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.core.audit import record_audit
from app.core.crud import crud_router
from app.core.deps import DbSession, require_permissions
from app.core.errors import NotFound
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.modules.inventory.models import PurchaseOrder, Supplier
from app.modules.purchasing import service
from app.modules.purchasing.schemas import (
    PaymentIn,
    POIn,
    POOut,
    POUpdate,
    ReceiveIn,
    StatusIn,
    SupplierIn,
    SupplierOut,
    SupplierUpdate,
)
from app.modules.users.models import User

router = APIRouter(prefix="/admin", tags=["admin-purchasing"])

supplier_admin = crud_router(
    model=Supplier,
    create_schema=SupplierIn,
    update_schema=SupplierUpdate,
    out_schema=SupplierOut,
    prefix="/admin/suppliers",
    tag="admin-purchasing",
    read_perm="purchasing.read",
    write_perm="purchasing.write",
    search_fields=("name", "phone"),
    order_by=None,
    html_fields=(),
)


def _out(po: PurchaseOrder) -> POOut:
    return POOut.model_validate(po, from_attributes=True)


async def _po_or_404(db: DbSession, po_id: int) -> PurchaseOrder:
    po = (await db.execute(select(PurchaseOrder).where(PurchaseOrder.id == po_id))).scalar_one_or_none()
    if po is None:
        raise NotFound("Purchase order not found")
    return po


@router.get("/purchase-orders", response_model=ApiResponse[list[POOut]])
async def list_pos(
    db: DbSession,
    page: PageParams = Depends(),
    status: str | None = None,
    _: User = Depends(require_permissions("purchasing.read")),
) -> dict:
    stmt = select(PurchaseOrder).order_by(PurchaseOrder.id.desc())
    if status:
        stmt = stmt.where(PurchaseOrder.status == status)
    total = len(list((await db.execute(stmt)).scalars()))
    rows = (await db.execute(stmt.offset(page.offset).limit(page.limit))).scalars().all()
    return paged([_out(po) for po in rows], page, total)


@router.get("/purchase-orders/{po_id}", response_model=ApiResponse[POOut])
async def get_po(
    po_id: int, db: DbSession, _: User = Depends(require_permissions("purchasing.read"))
) -> dict:
    return ok(_out(await _po_or_404(db, po_id)))


@router.post("/purchase-orders", response_model=ApiResponse[POOut], status_code=201)
async def create_po(
    body: POIn, db: DbSession, user: User = Depends(require_permissions("purchasing.write"))
) -> dict:
    return ok(_out(await service.create_po(db, body, user.id)))


@router.patch("/purchase-orders/{po_id}", response_model=ApiResponse[POOut])
async def update_po(
    po_id: int, body: POUpdate, db: DbSession, user: User = Depends(require_permissions("purchasing.write"))
) -> dict:
    po = await _po_or_404(db, po_id)
    if po.status not in ("draft", "ordered"):
        from app.core.errors import Conflict

        raise Conflict("Only draft or ordered purchase orders can be edited", code="PO_NOT_EDITABLE")
    for field in ("expected_at", "shipping_cost", "other_costs", "notes"):
        if getattr(body, field) is not None:
            setattr(po, field, getattr(body, field))
    record_audit(db, user.id, "po_update", "purchase_order", po.code, after=body.model_dump(mode="json"))
    await db.commit()
    return ok(_out(po))


@router.post("/purchase-orders/{po_id}/status", response_model=ApiResponse[POOut])
async def set_status(
    po_id: int, body: StatusIn, db: DbSession, user: User = Depends(require_permissions("purchasing.write"))
) -> dict:
    po = await _po_or_404(db, po_id)
    if body.to == "ordered" and po.status != "draft":
        from app.core.errors import Conflict

        raise Conflict("Only draft purchase orders can be ordered", code="PO_BAD_STATUS")
    if body.to == "cancelled" and po.status not in ("draft", "ordered"):
        from app.core.errors import Conflict

        raise Conflict("Only draft or ordered purchase orders can be cancelled", code="PO_BAD_STATUS")
    po.status = body.to
    record_audit(db, user.id, "po_status", "purchase_order", po.code, after={"to": body.to})
    await db.commit()
    return ok(_out(po))


@router.post("/purchase-orders/{po_id}/receive", response_model=ApiResponse[POOut])
async def receive_po(
    po_id: int, body: ReceiveIn, db: DbSession, user: User = Depends(require_permissions("purchasing.write"))
) -> dict:
    return ok(_out(await service.receive(db, po_id, body, user.id)))


@router.post("/purchase-orders/{po_id}/payments", response_model=ApiResponse[POOut])
async def record_payment(
    po_id: int, body: PaymentIn, db: DbSession, user: User = Depends(require_permissions("finance.write"))
) -> dict:
    po = await _po_or_404(db, po_id)
    po.amount_paid += body.amount
    record_audit(db, user.id, "po_payment", "purchase_order", po.code, after={"amount": str(body.amount)})
    await db.commit()
    return ok(_out(po))


routers = (supplier_admin, router)
