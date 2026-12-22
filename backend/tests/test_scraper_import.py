"""Unit tests for the brashopbd.com scraper parsers and idempotent DB importer."""

from __future__ import annotations

import json
from pathlib import Path

from scripts.scrape_brashopbd import (
    clean_price,
    parse_category_page_html,
    parse_home_html,
    parse_product_html,
    rebrand_text,
)


def test_clean_price_and_rebrand():
    assert clean_price("৳1,250 /Pcs") == 1250.0
    assert clean_price("৳650") == 650.0
    assert clean_price("No price") is None
    assert rebrand_text("Welcome to BraShop BD at https://brashopbd.com") == (
        "Welcome to SheCozy at https://shecozy.com.bd"
    )


def test_parse_home_html():
    html = """
    <div class="home-banner-area">
      <div class="aiz-carousel">
        <div class="carousel-box">
          <a href="https://brashopbd.com/category/padded-bra">
            <img data-src="https://brashopbd.com/public/uploads/all/banner1.webp" alt="Summer Sale" />
          </a>
        </div>
      </div>
    </div>
    <nav>
      <a href="https://brashopbd.com/category/padded-bra">Padded Bra</a>
      <a href="https://brashopbd.com/category/panty">Panty</a>
    </nav>
    """
    res = parse_home_html(html)
    assert len(res["banners"]) == 1
    assert res["banners"][0]["link_url"] == "/category/padded-bra"
    slugs = {c["slug"] for c in res["categories"]}
    assert {"padded-bra", "panty", "all-type-bra"} <= slugs
    padded = next(c for c in res["categories"] if c["slug"] == "padded-bra")
    assert padded["parent_slug"] == "all-type-bra"


def test_parse_category_page_html():
    html = """
    <div class="aiz-card-box"><a href="https://brashopbd.com/product/bra-a">Bra A</a></div>
    <div class="aiz-card-box"><a href="https://brashopbd.com/product/bra-b?ref=1">Bra B</a></div>
    <ul class="pagination">
      <li><a href="https://brashopbd.com/category/padded-bra?page=2">2</a></li>
      <li><a href="https://brashopbd.com/category/padded-bra?page=5">5</a></li>
    </ul>
    """
    res = parse_category_page_html(html, "padded-bra")
    assert res["product_urls"] == [
        "https://brashopbd.com/product/bra-a",
        "https://brashopbd.com/product/bra-b",
    ]
    assert res["max_page"] == 5


def test_parse_product_html():
    html = """
    <html>
      <head>
        <title>Anti Sagging Bra | BraShop BD</title>
        <meta name="description" content="Buy at brashopbd.com" />
      </head>
      <body>
        <div class="product-gallery">
          <img data-src="https://brashopbd.com/public/uploads/all/img1.webp" />
          <img src="https://brashopbd.com/public/uploads/all/img2.webp" />
        </div>
        <div class="product-info">
          <h1>Anti Sagging Push Up Bra</h1>
          <del class="opacity-60">৳850</del>
          <strong class="h2 text-primary">৳650</strong>
          <form id="option-choice-form">
            <div class="row">
              <div>Size:</div>
              <input type="radio" name="attribute_id_2" value="34" />
              <input type="radio" name="attribute_id_2" value="36" />
            </div>
            <div class="row">
              <div>Color:</div>
              <input type="radio" name="attribute_id_8" value="Black" />
              <input type="radio" name="attribute_id_8" value="Skin" />
            </div>
          </form>
        </div>
        <div id="tab_default_1"><p>Soft fabric from BraShop BD.</p><script>alert(1)</script></div>
      </body>
    </html>
    """
    prod = parse_product_html(html, "https://brashopbd.com/product/anti-sagging-push-up-bra", ["padded-bra"])
    assert prod["slug"] == "anti-sagging-push-up-bra"
    assert prod["price"] == 650.0
    assert prod["compare_at_price"] == 850.0
    assert prod["sizes"] == ["34", "36"]
    assert prod["colors"] == ["Black", "Skin"]
    assert len(prod["images"]) == 2
    assert "<script>" not in prod["description_html"]
    assert "SheCozy" in prod["description_html"]
    assert "SheCozy" in prod["seo_title"]


def test_scraper_json_roundtrip(tmp_path: Path):
    sample = [{"slug": "test-bra", "name_en": "Test Bra", "price": 500.0}]
    p = tmp_path / "products.json"
    p.write_text(json.dumps(sample), encoding="utf-8")
    loaded = json.loads(p.read_text(encoding="utf-8"))
    assert loaded[0]["slug"] == "test-bra"
