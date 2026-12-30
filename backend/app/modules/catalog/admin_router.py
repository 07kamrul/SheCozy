"""Admin catalog endpoints."""

import asyncio
import os
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile
from sqlalchemy import func, select

from app.core.crud import crud_router
from app.core.deps import DbSession, require_permissions
from app.core.errors import AppError, NotFound
from app.core.responses import ApiResponse, PageParams, ok, paged
from app.core.storage import save_image_with_meta
from app.core.text import slugify
from app.modules.catalog import admin_service as svc
from app.modules.catalog.caching import invalidate_catalog_cache
from app.modules.catalog.models import Attribute, AttributeValue, Brand, Category, Product, SizeChart
from app.modules.catalog.product_import import import_products, template_csv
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
    ProductImportIn,
    ProductImportOut,
    ProductIn,
    ProductUpdate,
    SizeChartIn,
    SizeChartOut,
    SizeChartUpdate,
    VariantIn,
    VariantUpdate,
)
from app.modules.content.models import BlogPost, CatalogSyncRun, Faq, MediaAsset, Page
from app.modules.promotions.models import Banner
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
async def update_product(
    product_id: int, body: ProductUpdate, db: DbSession, user: User = Depends(WRITE)
) -> dict:
    return ok(await svc.update_product(db, product_id, body, user.id))


@router.delete("/products/{product_id}", response_model=ApiResponse[None])
async def archive_product(product_id: int, db: DbSession, user: User = Depends(WRITE)) -> dict:
    await svc.archive_product(db, product_id, user.id)
    return ok()


@router.post("/products/bulk-status", response_model=ApiResponse[dict])
async def bulk_status(body: BulkStatusIn, db: DbSession, user: User = Depends(WRITE)) -> dict:
    updated, unknown_ids = await svc.bulk_status(db, body.product_ids, body.status, user.id)
    return ok({"updated": updated, "unknown_ids": unknown_ids})


@router.post("/products/import", response_model=ApiResponse[ProductImportOut])
async def import_product_list(body: ProductImportIn, db: DbSession, user: User = Depends(WRITE)) -> dict:
    """Check a product list, or add all its products. Upload the photos with POST /admin/media first."""
    return ok(await import_products(db, body, user))


@router.get("/products/import/template", response_class=Response)
async def product_list_template(db: DbSession, _: User = Depends(WRITE)) -> Response:
    return Response(
        await template_csv(db),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="products.csv"'},
    )


@router.post("/products/{product_id}/variants", response_model=ApiResponse[AdminProductOut], status_code=201)
async def add_variant(product_id: int, body: VariantIn, db: DbSession, user: User = Depends(WRITE)) -> dict:
    return ok(await svc.add_variant(db, product_id, body, user.id))


@router.post("/products/{product_id}/variants/generate", response_model=ApiResponse[AdminProductOut])
async def generate_variants(
    product_id: int, body: GenerateVariantsIn, db: DbSession, user: User = Depends(WRITE)
) -> dict:
    return ok(await svc.generate_variants(db, product_id, body, user.id))


@router.patch("/variants/{variant_id}", response_model=ApiResponse[AdminVariantOut])
async def update_variant(
    variant_id: int, body: VariantUpdate, db: DbSession, user: User = Depends(WRITE)
) -> dict:
    return ok(await svc.update_variant(db, variant_id, body, user.id))


@router.post("/media", response_model=ApiResponse[MediaOut], status_code=201)
async def upload_media(
    db: DbSession,
    file: UploadFile = File(...),
    folder: str = Query("products", max_length=30),
    user: User = Depends(WRITE),
) -> dict:
    saved = await save_image_with_meta(await file.read(), folder)
    db.add(
        MediaAsset(
            url=saved.url,
            relative_path=saved.relative_path,
            folder=saved.folder,
            original_filename=(file.filename or "")[:255] or None,
            content_type=saved.content_type,
            size_bytes=saved.size_bytes,
            width=saved.width,
            height=saved.height,
            sha256=saved.sha256,
            source="upload",
            uploaded_by=user.id,
        )
    )
    await db.commit()
    return ok(MediaOut(url=saved.url))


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
async def update_category(
    category_id: int, body: CategoryUpdate, db: DbSession, _: User = Depends(CATALOG)
) -> dict:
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


@router.post(
    "/attributes/{attribute_id}/values", response_model=ApiResponse[AttributeValueOut], status_code=201
)
async def add_attribute_value(
    attribute_id: int, body: AttributeValueIn, db: DbSession, _: User = Depends(CATALOG)
) -> dict:
    if await db.get(Attribute, attribute_id) is None:
        raise NotFound("Attribute not found")
    value = AttributeValue(attribute_id=attribute_id, **body.model_dump())
    db.add(value)
    await db.commit()
    await invalidate_catalog_cache()
    return ok(AttributeValueOut.model_validate(value))


def _sync_script_path() -> Path:
    return Path(__file__).resolve().parents[3] / "scripts" / "catalog_sync.sh"


def _serialize_sync_run(run: CatalogSyncRun) -> dict:
    return {
        "id": run.id,
        "state": run.state,
        "stage": run.stage,
        "source": run.source,
        "exit_code": run.exit_code,
        "message": run.message,
        "media_root": run.media_root,
        "summary": run.summary,
        "log_tail": run.log_tail,
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "finished_at": run.finished_at.isoformat() if run.finished_at else None,
        "updated_at": run.updated_at.isoformat() if run.updated_at else None,
    }


@router.get("/catalog-sync/status", response_model=ApiResponse[dict])
async def catalog_sync_status(db: DbSession, _: User = Depends(CATALOG)) -> dict:
    latest = (
        await db.execute(select(CatalogSyncRun).order_by(CatalogSyncRun.id.desc()).limit(1))
    ).scalar_one_or_none()
    status_data = _serialize_sync_run(latest) if latest is not None else None

    counts = {
        "categories": (await db.execute(select(func.count()).select_from(Category))).scalar_one(),
        "brands": (await db.execute(select(func.count()).select_from(Brand))).scalar_one(),
        "products": (
            await db.execute(
                select(func.count()).select_from(Product).where(Product.deleted_at.is_(None))
            )
        ).scalar_one(),
        "banners": (await db.execute(select(func.count()).select_from(Banner))).scalar_one(),
        "blogs": (await db.execute(select(func.count()).select_from(BlogPost))).scalar_one(),
        "faqs": (await db.execute(select(func.count()).select_from(Faq))).scalar_one(),
        "pages": (await db.execute(select(func.count()).select_from(Page))).scalar_one(),
        "media_assets": (await db.execute(select(func.count()).select_from(MediaAsset))).scalar_one(),
    }
    return ok({"sync": status_data, "counts": counts})


@router.post("/catalog-sync/trigger", response_model=ApiResponse[dict], status_code=202)
async def catalog_sync_trigger(
    update_existing: bool = Query(False),
    _: User = Depends(CATALOG),
) -> dict:
    script = _sync_script_path()
    if not script.is_file():
        raise AppError("Catalog sync script not found on this server", code="SYNC_SCRIPT_MISSING")
    env = os.environ.copy()
    env["SC_CATALOG_SYNC_UPDATE_EXISTING"] = "true" if update_existing else "false"
    env["SC_CATALOG_SYNC_SOURCE"] = "manual"
    proc = await asyncio.create_subprocess_exec("sh", str(script), env=env)
    return ok({"started": True, "pid": proc.pid, "update_existing": update_existing})


@router.post("/catalog-sync/upload-bundle", response_model=ApiResponse[dict])
async def catalog_sync_upload_bundle(
    db: DbSession,
    file: UploadFile = File(...),
    update_existing: bool = Query(False),
    dry_run: bool = Query(False),
    _: User = Depends(CATALOG),
) -> dict:
    from app.core.config import get_settings
    from scripts.catalog_bundle import BundleError, extract_bundle, index_media_assets, verify_scrape
    from scripts.import_scraped import import_scraped_data, invalidate_storefront_caches

    media_root = Path(get_settings().media_root)
    started_at = datetime.now(UTC)
    with tempfile.TemporaryDirectory(prefix="shecozy-bundle-") as tmp:
        tmp_dir = Path(tmp)
        bundle_path = tmp_dir / "catalog.tar.gz"
        data_dir = tmp_dir / "scraped"
        with bundle_path.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                out.write(chunk)
        try:
            extracted = extract_bundle(bundle_path, data_dir, media_root)
            report = verify_scrape(data_dir, media_root)
            if report.missing_files:
                raise BundleError(f"{len(report.missing_files)} media files missing")
        except BundleError as exc:
            raise AppError(str(exc), code="INVALID_BUNDLE") from exc

        summary = await import_scraped_data(
            db, data_dir=data_dir, replace_demo=False, update_existing=update_existing, publish=False
        )
        indexed = await index_media_assets(db, data_dir, media_root, source="bundle")
        summary["media_assets_indexed"] = indexed
        if dry_run:
            await db.rollback()
        else:
            now = datetime.now(UTC)
            db.add(
                CatalogSyncRun(
                    state="succeeded",
                    stage="done",
                    source="bundle",
                    exit_code=0,
                    message="Uploaded catalog bundle imported successfully",
                    media_root=str(media_root),
                    summary=summary,
                    started_at=started_at,
                    finished_at=now,
                )
            )
            await db.commit()
            await invalidate_storefront_caches()
        return ok({"extracted_files": extracted, "dry_run": dry_run, "summary": summary})


brand_router = crud_router(model=Brand, create_schema=BrandIn, update_schema=BrandUpdate, out_schema=BrandOut,
                           prefix="/admin/brands", tag="admin-brands", read_perm="products.read",
                           write_perm="catalog.write", search_fields=("name",), order_by=Brand.name,
                           on_change=invalidate_catalog_cache)
attribute_router = crud_router(
    model=Attribute,
    create_schema=AttributeIn,
    update_schema=AttributeUpdate,
    out_schema=AttributeOut,
    prefix="/admin/attribute-defs",
    tag="admin-attributes",
    read_perm="products.read",
    write_perm="catalog.write",
    on_change=invalidate_catalog_cache,
)
size_chart_router = crud_router(
    model=SizeChart,
    create_schema=SizeChartIn,
    update_schema=SizeChartUpdate,
    out_schema=SizeChartOut,
    prefix="/admin/size-charts",
    tag="admin-size-charts",
    read_perm="products.read",
    write_perm="catalog.write",
    search_fields=("name",),
    on_change=invalidate_catalog_cache,
)
