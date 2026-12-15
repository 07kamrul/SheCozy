"""Admin catalog endpoints."""

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy import select

from app.core.crud import crud_router
from app.core.deps import DbSession, require_permissions
from app.core.errors import NotFound
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.core.storage import save_image
from app.core.text import slugify
from app.modules.catalog import admin_service as svc
from app.modules.catalog.models import Attribute, AttributeValue, Brand, Category, SizeChart
from app.modules.catalog.queries import invalidate_catalog_cache
from app.modules.catalog.schemas import (
    AdminProductOut,
    AdminProductRow,
    AdminVariantOut,
    AttributeIn,
    AttributeOut,
    AttributeUpdate,
    AttributeValueIn,
    AttributeValueOut,
    BrandIn,
    BrandOut,
    BrandUpdate,
    BulkStatusIn,
    CategoryIn,
    CategoryOut,
    CategoryUpdate,
    GenerateVariantsIn,
    MediaOut,
    ProductIn,
    ProductUpdate,
    SizeChartIn,
    SizeChartOut,
    SizeChartUpdate,
    VariantIn,
    VariantUpdate,
)
from app.modules.users.models import User

router = APIRouter(prefix="/admin", tags=["admin-catalog"])
READ = require_permissions("products.read")
WRITE = require_permissions("products.write")
CATALOG = require_permissions("catalog.write")


@router.get("/products", response_model=ApiResponse[list[AdminProductRow]])
async def list_products(
    db: DbSession, page: PageParams = Depends(), q: str | None = Query(None, max_length=100),
    status: str | None = None, category_id: int | None = None, _: User = Depends(READ),
) -> dict:
    rows, total = await svc.list_admin_products(db, page, q, status, category_id)
    return paged(rows, page, total)


@router.post("/products", response_model=ApiResponse[AdminProductOut], status_code=201)
async def create_product(body: ProductIn, db: DbSession, user: User = Depends(WRITE)) -> dict:
    return ok(await svc.create_product(db, body, user.id))


@router.get("/products/{product_id}", response_model=ApiResponse[AdminProductOut])
async def get_product(product_id: int, db: DbSession, _: User = Depends(READ)) -> dict:
    return ok(await svc.admin_product(db, product_id))


@router.patch("/products/{product_id}", response_model=ApiResponse[AdminProductOut])
async def update_product(product_id: int, body: ProductUpdate, db: DbSession, user: User = Depends(WRITE)) -> dict:
    return ok(await svc.update_product(db, product_id, body, user.id))


@router.delete("/products/{product_id}", response_model=ApiResponse[None])
async def archive_product(product_id: int, db: DbSession, user: User = Depends(WRITE)) -> dict:
    await svc.archive_product(db, product_id, user.id)
    return ok()


@router.post("/products/bulk-status", response_model=ApiResponse[dict])
async def bulk_status(body: BulkStatusIn, db: DbSession, user: User = Depends(WRITE)) -> dict:
    updated, unknown_ids = await svc.bulk_status(db, body.product_ids, body.status, user.id)
    return ok({"updated": updated, "unknown_ids": unknown_ids})


@router.post("/products/{product_id}/variants", response_model=ApiResponse[AdminProductOut], status_code=201)
async def add_variant(product_id: int, body: VariantIn, db: DbSession, user: User = Depends(WRITE)) -> dict:
    return ok(await svc.add_variant(db, product_id, body, user.id))


@router.post("/products/{product_id}/variants/generate", response_model=ApiResponse[AdminProductOut])
async def generate_variants(
    product_id: int, body: GenerateVariantsIn, db: DbSession, user: User = Depends(WRITE)
) -> dict:
    return ok(await svc.generate_variants(db, product_id, body, user.id))


@router.patch("/variants/{variant_id}", response_model=ApiResponse[AdminVariantOut])
async def update_variant(variant_id: int, body: VariantUpdate, db: DbSession, user: User = Depends(WRITE)) -> dict:
    return ok(await svc.update_variant(db, variant_id, body, user.id))


@router.post("/media", response_model=ApiResponse[MediaOut], status_code=201)
async def upload_media(file: UploadFile = File(...), folder: str = Query("products", max_length=30),
                       _: User = Depends(WRITE)) -> dict:
    return ok(MediaOut(url=await save_image(await file.read(), folder)))


@router.post("/categories", response_model=ApiResponse[CategoryOut], status_code=201)
async def create_category(body: CategoryIn, db: DbSession, _: User = Depends(CATALOG)) -> dict:
    data = body.model_dump()
    data["slug"] = data["slug"] or slugify(body.name_en)
    cat = Category(**data)
    db.add(cat)
    await db.commit()
    await invalidate_catalog_cache()
    return ok(CategoryOut.model_validate(cat))


@router.get("/categories", response_model=ApiResponse[list[CategoryOut]])
async def list_categories(db: DbSession, _: User = Depends(READ)) -> dict:
    rows = (await db.execute(select(Category).order_by(Category.sort_order, Category.id))).scalars().all()
    return ok([CategoryOut.model_validate(c) for c in rows])


@router.patch("/categories/{category_id}", response_model=ApiResponse[CategoryOut])
async def update_category(category_id: int, body: CategoryUpdate, db: DbSession, _: User = Depends(CATALOG)) -> dict:
    cat = await db.get(Category, category_id)
    if cat is None:
        raise NotFound("Category not found")
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(cat, key, value)
    await db.commit()
    await invalidate_catalog_cache()
    return ok(CategoryOut.model_validate(cat))


@router.delete("/categories/{category_id}", response_model=ApiResponse[None])
async def delete_category(category_id: int, db: DbSession, _: User = Depends(CATALOG)) -> dict:
    cat = await db.get(Category, category_id)
    if cat is None:
        raise NotFound("Category not found")
    cat.is_active = False  # soft-disable: products keep their history
    await db.commit()
    await invalidate_catalog_cache()
    return ok()


@router.get("/attributes", response_model=ApiResponse[list[AttributeOut]])
async def list_attributes(db: DbSession, _: User = Depends(READ)) -> dict:
    rows = (await db.execute(select(Attribute).order_by(Attribute.sort_order))).scalars().all()
    return ok([AttributeOut.model_validate(a) for a in rows])


@router.post("/attributes/{attribute_id}/values", response_model=ApiResponse[AttributeValueOut], status_code=201)
async def add_attribute_value(
    attribute_id: int, body: AttributeValueIn, db: DbSession, _: User = Depends(CATALOG)
) -> dict:
    if await db.get(Attribute, attribute_id) is None:
        raise NotFound("Attribute not found")
    value = AttributeValue(attribute_id=attribute_id, **body.model_dump())
    db.add(value)
    await db.commit()
    return ok(AttributeValueOut.model_validate(value))


brand_router = crud_router(model=Brand, create_schema=BrandIn, update_schema=BrandUpdate, out_schema=BrandOut,
                           prefix="/admin/brands", tag="admin-brands", read_perm="products.read",
                           write_perm="catalog.write", search_fields=("name",), order_by=Brand.name)
attribute_router = crud_router(model=Attribute, create_schema=AttributeIn, update_schema=AttributeUpdate,
                               out_schema=AttributeOut, prefix="/admin/attribute-defs", tag="admin-attributes",
                               read_perm="products.read", write_perm="catalog.write")
size_chart_router = crud_router(model=SizeChart, create_schema=SizeChartIn, update_schema=SizeChartUpdate,
                                out_schema=SizeChartOut, prefix="/admin/size-charts", tag="admin-size-charts",
                                read_perm="products.read", write_perm="catalog.write", search_fields=("name",))
