"""Home side banners / more_to_love sections, sitemap.xml and robots.txt."""

from xml.etree import ElementTree

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import Category, Product
from app.modules.content.models import BlogPost, Page
from app.modules.promotions.models import Banner, Campaign
from tests.factories import headers_for, make_catalog, make_staff

API = "/api/v1"
SITE = "http://localhost:4200"
NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}


async def test_home_returns_side_banners_separately_sorted(client: AsyncClient, db: AsyncSession) -> None:
    # Arrange
    db.add_all(
        [
            Banner(placement="home_hero", image_desktop="/hero.webp", sort_order=0),
            Banner(placement="home_side", title="B", image_desktop="/b.webp", sort_order=2),
            Banner(placement="home_side", title="A", image_desktop="/a.webp", sort_order=1),
            Banner(placement="home_side", title="Off", image_desktop="/x.webp", is_active=False),
        ]
    )
    await db.commit()

    # Act
    data = (await client.get(f"{API}/home")).json()["data"]

    # Assert
    assert [b["image_desktop"] for b in data["banners"]] == ["/hero.webp"]
    assert [b["title"] for b in data["side_banners"]] == ["A", "B"]
    assert data["side_banners"][0]["placement"] == "home_side"


async def test_admin_can_create_home_side_banner_and_more_to_love_section(
    client: AsyncClient, db: AsyncSession
) -> None:
    headers = headers_for(await make_staff(db, ["marketing.read", "marketing.write"]))

    banner = await client.post(
        f"{API}/admin/banners",
        headers=headers,
        json={"placement": "home_side", "image_desktop": "/side.webp"},
    )
    section = await client.post(
        f"{API}/admin/home-sections",
        headers=headers,
        json={
            "type": "more_to_love",
            "title_en": "More to Love",
            "config": {"sort": "best_selling", "limit": 12},
        },
    )

    assert banner.status_code == 201
    assert section.status_code == 201
    home = (await client.get(f"{API}/home")).json()["data"]
    assert home["side_banners"][0]["image_desktop"] == "/side.webp"
    assert home["sections"][0]["type"] == "more_to_love"
    assert home["sections"][0]["config"] == {"sort": "best_selling", "limit": 12}


async def test_admin_rejects_unknown_banner_placement(client: AsyncClient, db: AsyncSession) -> None:
    headers = headers_for(await make_staff(db, ["marketing.read", "marketing.write"]))

    res = await client.post(
        f"{API}/admin/banners", headers=headers, json={"placement": "nowhere", "image_desktop": "/x.webp"}
    )

    assert res.status_code == 422


async def _seed_content(db: AsyncSession) -> None:
    catalog = await make_catalog(db)
    db.add_all(
        [
            Category(slug="hidden-cat", name_en="Hidden", is_active=False),
            Product(
                slug="draft-product",
                name_en="Draft",
                primary_category_id=catalog["category"].id,
                status="draft",
            ),
            Campaign(slug="eid-sale", name="Eid Sale", type="collection"),
            Campaign(slug="old-sale", name="Old", is_active=False),
            BlogPost(slug="care-guide", title="Care guide", status="published"),
            BlogPost(slug="draft-post", title="Draft", status="draft"),
            Page(slug="about", title_en="About"),
            Page(slug="hidden-page", title_en="Hidden", is_active=False),
        ]
    )
    await db.commit()


async def test_sitemap_lists_only_public_urls_with_absolute_locations(
    client: AsyncClient, db: AsyncSession
) -> None:
    # Arrange
    await _seed_content(db)

    # Act
    res = await client.get(f"{API}/seo/sitemap.xml")

    # Assert
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/xml")
    root = ElementTree.fromstring(res.text)
    locs = {el.text for el in root.findall("s:url/s:loc", NS)}
    expected = {
        f"{SITE}{p}"
        for p in (
            "/",
            "/shop",
            "/categories",
            "/faq",
            "/blog",
            "/category/push-up-bra",
            "/product/soft-push-up-bra",
            "/collections/eid-sale",
            "/blog/care-guide",
            "/page/about",
        )
    }
    assert expected <= locs
    for hidden in (
        "/category/hidden-cat",
        "/product/draft-product",
        "/collections/old-sale",
        "/blog/draft-post",
        "/page/hidden-page",
    ):
        assert f"{SITE}{hidden}" not in locs
    product_url = next(
        u for u in root.findall("s:url", NS) if u.find("s:loc", NS).text.endswith("/product/soft-push-up-bra")
    )
    assert product_url.find("s:lastmod", NS) is not None


async def test_sitemap_is_cached(client: AsyncClient, db: AsyncSession) -> None:
    first = (await client.get(f"{API}/seo/sitemap.xml")).text
    db.add(Page(slug="new-page", title_en="New"))
    await db.commit()

    second = (await client.get(f"{API}/seo/sitemap.xml")).text

    assert first == second
    assert "/page/new-page" not in second


async def test_robots_txt_blocks_private_paths_and_points_to_sitemap(client: AsyncClient) -> None:
    res = await client.get(f"{API}/seo/robots.txt")

    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/plain")
    lines = res.text.splitlines()
    assert "User-agent: *" in lines
    assert "Allow: /" in lines
    for path in ("/account", "/checkout", "/cart", "/payment"):
        assert f"Disallow: {path}" in lines
    assert f"Sitemap: {SITE}/sitemap.xml" in lines


async def test_sitemap_percent_encodes_non_ascii_slugs(client: AsyncClient, db: AsyncSession) -> None:
    db.add(Page(slug="আমাদের-কথা", title_en="About"))
    await db.commit()

    res = await client.get(f"{API}/seo/sitemap.xml")

    locs = {el.text for el in ElementTree.fromstring(res.text).findall("s:url/s:loc", NS)}
    assert (
        f"{SITE}/page/%E0%A6%86%E0%A6%AE%E0%A6%BE%E0%A6%A6%E0%A7%87%E0%A6%B0-%E0%A6%95%E0%A6%A5%E0%A6%BE"
        in locs
    )
