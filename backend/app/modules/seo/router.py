"""Public SEO endpoints. These return raw XML / text (no JSON envelope) so the SSR server can proxy them."""

from fastapi import APIRouter
from fastapi.responses import PlainTextResponse, Response

from app.core.deps import DbSession
from app.modules.seo import service

router = APIRouter(prefix="/seo", tags=["seo"])


@router.get("/sitemap.xml", response_class=Response, responses={200: {"content": {"application/xml": {}}}})
async def sitemap(db: DbSession) -> Response:
    return Response(content=await service.sitemap_xml(db), media_type="application/xml")


@router.get("/robots.txt", response_class=PlainTextResponse)
async def robots() -> PlainTextResponse:
    return PlainTextResponse(service.robots_txt())


routers: tuple[APIRouter, ...] = (router,)
