"""What the scraper makes of pages that miss something or are built differently from the usual ones."""

from typing import Any

import pytest

from scripts.scrape_brashopbd import (
    parse_blog_index_html,
    parse_faq_html,
    parse_home_html,
    parse_product_html,
    slug_from_url,
)

URL = "https://brashopbd.com/product/soft-lace-bra"


def _product(html: str, categories: list[str] | None = None) -> dict[str, Any]:
    return parse_product_html(html, URL, categories or [])


def _form(rows: str) -> str:
    return f'<div><form id="option-choice-form">{rows}</form></div>'


# ---------- product page: price ----------
@pytest.mark.parametrize(
    ("html", "price", "old_price"),
    [
        ('<strong class="h2">৳900</strong><strong class="h4">৳800</strong>', 800.0, None),
        ('<del><strong class="h4">৳999</strong></del><strong class="h2">৳900</strong>', 900.0, 999.0),
        ('<strong class="h4">Call us</strong><span class="fs-20 fw-600">৳1,250.50</span>', 1250.5, None),
        ('<meta property="og:price:amount" content="৳ 640"><p>৳10</p>', 640.0, None),
        ('<meta property="og:price:amount" content="640"><p>৳10</p>', 10.0, None),
        ("<del>৳700</del><p>Now ৳650</p>", 650.0, 700.0),
        ("<del>৳700</del>", 700.0, None),
        ('<del>৳500</del><strong class="h4">৳500</strong>', 500.0, None),
        ("<p>No price at all</p>", 0.0, None),
    ],
    ids=[
        "first selector wins",
        "struck out price is the old one",
        "text without a price is passed over",
        "price from the page's metadata",
        "metadata without the currency sign is no price",
        "first price in the text",
        "only an old price",
        "old price that is not higher",
        "no price",
    ],
)
def test_product_price(html: str, price: float, old_price: float | None) -> None:
    product = _product(html)

    assert (product["price"], product["compare_at_price"]) == (price, old_price)


def test_product_price_is_read_next_to_the_options_not_from_other_products() -> None:
    others = '<div class="related"><strong class="h4">৳100</strong></div>'

    product = _product(
        f'{others}<div><strong class="h4">৳800</strong><form id="option-choice-form"></form></div>'
    )

    assert product["price"] == 800.0


# ---------- product page: sizes and colours ----------
@pytest.mark.parametrize(
    ("rows", "sizes", "colors"),
    [
        ('<div class="row">Size <input type="radio" value="34"></div>', ["34"], ["Assorted"]),
        ('<div class="row">Pick <input type="radio" name="color" value="X"></div>', ["Free Size"], ["X"]),
        ('<div class="row"><input type="radio" value="Skin"></div>', ["Free Size"], ["Skin"]),
        ('<div class="row"><input type="radio" value="XL"></div>', ["XL"], ["Assorted"]),
        ('<div class="row">Size <input type="radio" value=" "></div>', ["Free Size"], ["Assorted"]),
        ('<div class="row">Size <input type="number" value="1"></div>', ["Free Size"], ["Assorted"]),
        (
            '<div class="row">Size <input type="radio" value="m"><input type="radio" value="M"></div>'
            '<div class="row">Size <input type="radio" value=" L "><input type="radio" value="m"></div>',
            ["m", "L"],
            ["Assorted"],
        ),
    ],
    ids=["size", "named colour", "looks like a colour", "anything else", "blank", "quantity", "repeated"],
)
def test_product_options(rows: str, sizes: list[str], colors: list[str]) -> None:
    product = _product(_form(rows))

    assert (product["sizes"], product["colors"]) == (sizes, colors)


# ---------- product page: the rest ----------
@pytest.mark.parametrize(
    ("html", "in_stock"),
    [
        ('<span id="available-quantity">3</span>', True),
        ('<span id="available-quantity">0</span>', False),
        ('<span id="available-quantity">many</span>', True),
        ('<button class="out-of-stock">Out of Stock</button>', False),
        ('<button class="out-of-stock d-none">Out of Stock</button>', True),
        ("<p>Never out of stock</p>", True),
    ],
)
def test_product_stock(html: str, in_stock: bool) -> None:
    assert _product(html)["in_stock"] is in_stock


@pytest.mark.parametrize(
    ("link", "brand"),
    [
        ('<a href="/brand/guddi"> Guddi  Co </a>', "Guddi  Co"),
        ('<a href="/brand/guddi"><img alt=" Guddi "></a>', "Guddi"),
        ('<a href="/brand/like-me"><img></a>', "Like Me"),
        ("", None),
    ],
)
def test_product_brand(link: str, brand: str | None) -> None:
    assert _product(link)["brand"] == brand


def test_product_page_without_anything_gets_its_name_from_the_address() -> None:
    product = _product("<p></p>")

    assert (product["slug"], product["name_en"]) == ("soft-lace-bra", "Soft Lace Bra")
    assert (product["seo_title"], product["seo_description"]) == ("Soft Lace Bra", None)
    assert (product["short_description"], product["description_html"]) == (
        "Soft Lace Bra",
        "<p>Soft Lace Bra</p>",
    )
    assert (product["images"], product["video_url"], product["categories"]) == ([], None, [])


def test_product_texts_are_cut_to_the_length_the_shop_stores() -> None:
    long = "x" * 600

    product = _product(
        f'<title>{long}</title><h1>{long}</h1><div id="tab_default_1"><p>{long}</p></div>'
        '<meta name="description" content=" ">'
    )

    assert (len(product["name_en"]), len(product["seo_title"])) == (200, 160)
    assert (len(product["short_description"]), product["seo_description"]) == (450, None)
    assert product["description_html"] == f"<div><p>{long}</p></div>"


@pytest.mark.parametrize(
    ("html", "images"),
    [
        (
            '<div class="product-gallery"><img data-src="/placeholder.png" src="/a.jpg">'
            '<img src="data:x"></div>',
            ["https://brashopbd.com/a.jpg"],
        ),
        ('<meta property="og:image" content=" /share.jpg ">', ["https://brashopbd.com/share.jpg"]),
        ('<meta property="og:image" content="">', []),
    ],
)
def test_product_images(html: str, images: list[str]) -> None:
    assert _product(html)["images"] == images


@pytest.mark.parametrize(
    ("html", "video"),
    [
        ('<iframe src="https://youtu.be/abc"></iframe>', "https://youtu.be/abc"),
        ('<iframe src="//www.youtube.com/embed/abc"></iframe>', None),
        ('<iframe src="https://maps.example/1"></iframe>', None),
        (f'<iframe src="https://youtu.be/{"a" * 600}"></iframe>', f"https://youtu.be/{'a' * 483}"),
    ],
)
def test_product_video(html: str, video: str | None) -> None:
    assert _product(html)["video_url"] == video


def test_product_categories_come_from_the_breadcrumb_only_when_none_are_known() -> None:
    html = (
        '<ul class="breadcrumb"><a href="/category/panty"></a><a href="/category/nav-element-list"></a></ul>'
        '<a class="text-reset" href="/category/tops">T</a><a class="text-reset" href="/category/panty">P</a>'
    )

    assert _product(html)["categories"] == ["panty", "tops"]
    assert _product(html, ["padded-bra"])["categories"] == ["padded-bra"]


# ---------- home page ----------
def _slides(classes: str, *names: str) -> str:
    images = "".join(f'<a href="/s/{name}"><img src="/{name}.jpg" alt="{name}"></a>' for name in names)
    return f'<div class="aiz-carousel {classes}">{images}</div>'


@pytest.mark.parametrize(
    ("carousels", "pairs"),
    [
        ([_slides("d-lg-block", "a", "b"), _slides("d-lg-none", "m")], [("a", "m"), ("b", "m")]),
        ([_slides("d-lg-block", "a"), _slides("d-lg-none", "m", "n")], [("a", "m")]),
        ([_slides("", "g"), _slides("d-lg-none", "m")], [("g", "m")]),
        ([_slides("d-lg-none", "m")], [("m", "m")]),
        ([_slides("d-lg-block", "a", "a")], [("a", "a")]),
        ([_slides("", *"abcdefghijkl")], [(name, name) for name in "abcdefghij"]),
    ],
    ids=["fewer for phones", "more for phones", "no desktop ones", "only for phones", "repeated", "many"],
)
def test_home_banners(carousels: list[str], pairs: list[tuple[str, str]]) -> None:
    banners = parse_home_html(f'<div class="home-banner-area">{"".join(carousels)}</div>')["banners"]

    shown = [(b["image_url"], b["image_mobile"], b["link_url"], b["sort_order"]) for b in banners]
    shop = "https://brashopbd.com"
    assert shown == [
        (f"{shop}/{wide}.jpg", f"{shop}/{phone}.jpg", f"/s/{wide}", order)
        for order, (wide, phone) in enumerate(pairs)
    ]


@pytest.mark.parametrize(
    ("image", "title", "link"),
    [
        ('<img src="/a.jpg">', "Banner 1", "/shop"),
        ('<a href="javascript:void(0)"><img src="/a.jpg" alt="Sale"></a>', "Sale", "/shop"),
        ('<a href="https://brashopbd.com"><img src="/a.jpg" alt="Sale"></a>', "Sale", "/shop"),
        ('<a href="https://other.example/x"><img src="/a.jpg" alt="Sale"></a>', "Sale", "/shop"),
        (f'<a href=" /deals "><img src="/a.jpg" alt="{"x" * 130}"></a>', "x" * 120, "/deals"),
    ],
)
def test_home_banner_title_and_link(image: str, title: str, link: str) -> None:
    page = f'<div class="home-banner-area"><div class="aiz-carousel">{image}</div></div>'

    [banner] = parse_home_html(page)["banners"]

    assert (banner["title"], banner["link_url"]) == (title, link)


def test_home_categories_are_merged_by_their_address() -> None:
    page = (
        '<a href="/category/panty">Panty</a>'
        '<a href="/category/panty"><img src="/p.jpg" alt="Panty and Briefs"></a>'
        f'<a href="/category/panty">{"Long " * 20}</a>'
        '<a href="/category/two%20words">No</a><a href="/category/nav-element-list">No</a>'
        '<a href="/category/bikini-set"></a>'
    )

    categories = parse_home_html(page)["categories"]

    assert [(c["slug"], c["name_en"], c["image_url"]) for c in categories] == [
        ("panty", "Panty and Briefs", "https://brashopbd.com/p.jpg"),
        ("bikini-set", "Bikini Set", None),
    ]


@pytest.mark.parametrize(
    ("footer", "found"),
    [
        (f"<footer><div>About Us {'a' * 60}</div></footer>", f"<div>About Us {'a' * 60}</div>"),
        ("<footer><div>About Us: short</div></footer>", ""),
        (f"<footer><div>About Us {'a' * 2000}</div></footer>", ""),
        (f"<div>About Us {'a' * 60}</div>", ""),
    ],
    ids=["text", "too short", "too long", "not in the footer"],
)
def test_home_about_us_text(footer: str, found: str) -> None:
    assert parse_home_html(footer)["about_us_html"] == found


# ---------- FAQs, blog and addresses ----------
def test_faq_page_leaves_out_questions_without_an_answer() -> None:
    page = '<section class="mb-4"><p>1. Is it warm?</p><p>Very  warm.</p><p>2. Is it soft?</p></section>'

    faqs = parse_faq_html(page)

    assert [(f["question_en"], f["answer_en"], f["sort_order"]) for f in faqs] == [
        ("Is it warm?", "Very warm.", 0)
    ]


def test_faq_page_without_questions_gives_none() -> None:
    assert parse_faq_html("<p>Ask us anything</p>") == []


def test_blog_index_without_cards_uses_every_link_once() -> None:
    page = '<a href="/blog/a?x=1">A</a><a href="/blog/a#top">A</a><a href="/blog/b">B</a><a>None</a>'

    assert parse_blog_index_html(page) == [
        {"url": f"https://brashopbd.com/blog/{slug}", "category": "Care & Hygiene", "cover_url": None}
        for slug in ("a", "b")
    ]


@pytest.mark.parametrize(
    ("url", "slug"),
    [
        ("https://brashopbd.com/product/soft-bra/", "soft-bra"),
        ("https://brashopbd.com/product/soft-bra/reviews", "soft-bra"),
        ("https://brashopbd.com/product/soft%20bra", "soft bra"),
        ("https://brashopbd.com/something/soft-bra?x=1", "soft-bra"),
        ("https://brashopbd.com", ""),
    ],
)
def test_slug_from_url(url: str, slug: str) -> None:
    assert slug_from_url(url, "product") == slug
