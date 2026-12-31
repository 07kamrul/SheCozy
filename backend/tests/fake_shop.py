"""A small made-up copy of the shop that scripts.scrape_brashopbd reads. Nothing here reaches the network."""

import asyncio
from collections.abc import Mapping, Sequence
from functools import partial

import httpx
import pytest

SHOP = "https://brashopbd.com"
LONGEST_WAIT_SECONDS = 30  # then a test fails instead of hanging
_wait = asyncio.sleep

# What a page answers with: its text or bytes, an error status, or one of those per attempt.
Answer = str | bytes | int | Exception
Pages = Mapping[str, Answer | Sequence[Answer]]


class FakeShop:
    """Serves `pages` by "METHOD /path" (404 for the rest) and remembers what it was asked.

    `slower_than` names slow pages: each answers only after the last answer of the page it is mapped to.
    """

    def __init__(self, pages: Pages, slower_than: Mapping[str, str] | None = None) -> None:
        self.pages = dict(pages)
        self.slower_than = dict(slower_than or {})
        self.requests: list[httpx.Request] = []
        self.waits: list[float] = []
        self.most_at_once = 0
        self._open = 0
        self._served = {key: asyncio.Event() for key in self.slower_than.values()}

    def asked(self) -> list[str]:
        return [_key(request) for request in self.requests]

    async def answer(self, request: httpx.Request) -> httpx.Response:
        key = _key(request)
        self.requests.append(request)
        self._open += 1
        self.most_at_once = max(self.most_at_once, self._open)
        try:
            await _wait(0)
            if key in self.slower_than:
                async with asyncio.timeout(LONGEST_WAIT_SECONDS):
                    await self._served[self.slower_than[key]].wait()
            return self._response(key)
        finally:
            self._open -= 1

    def _response(self, key: str) -> httpx.Response:
        answers = self.pages.get(key, 404)
        answers = answers if isinstance(answers, list | tuple) else (answers,)
        attempt = min(self.asked().count(key), len(answers))
        if attempt == len(answers) and key in self._served:
            self._served[key].set()
        found = answers[attempt - 1]
        if isinstance(found, Exception):
            raise found
        if isinstance(found, int):
            return httpx.Response(found, text="error page")
        return httpx.Response(200, content=found)


def _key(request: httpx.Request) -> str:
    return f"{request.method} {request.url.raw_path.decode()}"


def open_shop(monkeypatch: pytest.MonkeyPatch, shop: FakeShop) -> None:
    """Every httpx client talks to `shop`, and the pauses between attempts are noted instead of waited for."""

    async def note(delay: float) -> None:
        shop.waits.append(delay)
        await _wait(0)

    monkeypatch.setattr(
        httpx, "AsyncClient", partial(httpx.AsyncClient, transport=httpx.MockTransport(shop.answer))
    )
    monkeypatch.setattr(asyncio, "sleep", note)


HOME = """
<html>
  <head><meta name="csrf-token" content="token-1"></head>
  <body>
    <div class="home-banner-area">
      <div class="aiz-carousel d-none d-lg-block">
        <a href="https://brashopbd.com/category/panty"><img data-src="/img/sale.jpg" alt="Bra Shop sale"></a>
      </div>
      <div class="aiz-carousel d-lg-none"><a href="#"><img src="/img/sale-phone.jpg" alt="Sale"></a></div>
    </div>
    <a href="/category/padded-bra">Padded Bra</a>
    <a href="/category/panty"><img src="/img/panty.png" alt="Panty"></a>
    <footer><div>About Us Bra Shop is a trusted online lingerie store in Dhaka, Bangladesh.</div></footer>
  </body>
</html>
"""
CATEGORIES = """
<a href="/category/panty">Panty and Briefs</a>
<a href="/category/nightwear"><img data-src="/img/night.webp"></a>
<a href="/category/nav-element-list">Menu</a>
"""
SOFT_BRA = """
<html>
  <head>
    <title>Soft Bra | Bra Shop BD</title>
    <meta name="description" content="Soft bra from Bra Shop.">
  </head>
  <body>
    <div class="product-gallery">
      <img data-src="/img/soft-1.webp"><img src="/img/soft-2"><img data-src="/img/soft-1.webp">
    </div>
    <div>
      <h1>Soft Bra</h1>
      <del>৳1,050</del> <strong class="h4 text-primary">৳893</strong>
      <form id="option-choice-form">
        <div class="row">Size: <input type="radio" value="34"><input type="radio" value="36"></div>
        <div class="row">Color: <input type="radio" value="Black"><input type="radio" value="black"></div>
      </form>
    </div>
    <a href="/brand/guddi">Guddi</a>
    <span id="available-quantity">7</span>
    <div id="tab_default_1"><p>Soft cups from Bra Shop.</p><script>alert(1)</script></div>
    <div id="tab_default_2"><iframe src="https://www.youtube.com/embed/abc"></iframe></div>
  </body>
</html>
"""
LACE_PANTY = '<h1>Lace Panty</h1><strong class="h4">৳250</strong><span id="available-quantity">0</span>'
NET_TOP = '<h1>Net Top</h1><strong class="h4">৳300</strong><a href="/brand/juliet-x"></a>'
UNREADABLE = '<h1>Cup Bra</h1><div class="product-gallery"><img src="https://[broken/a.webp"></div>'
BLOG_INDEX = """
<div class="card"><span class="opacity-50">Editorial</span>
  <a href="/blog/care-guide"><img data-src="/img/care.webp"></a></div>
<div class="card"><span class="opacity-50">12 views</span><a href="/blog/fit-guide?ref=1">Fit</a></div>
<div class="card"><a href="/blog/deleted">Deleted</a></div>
"""
FIT_POST = """
<section>
  <img src="/img/logo.png"><img src="/img/fit.jpg">
  <h1>Fit guide</h1><article><p>Measure twice at Bra Shop.</p></article>
</section>
"""
FAQ = """
<section class="mb-4"><div class="p-4 bg-white">
  <div>1. How do I order?</div><div>Call Bra Shop.</div>
  <div>2. Is COD available?</div><div>Yes.</div>
</div></section>
"""

# One page of every kind, and one of every way a page can fail.
FULL_SHOP: Pages = {
    "GET /": HOME,
    "GET /categories": CATEGORIES,
    "POST /home/section/featured": '<a href="/product/soft-bra">Soft Bra</a>',
    "POST /home/section/best_selling": '<a href="/product/lace-panty"></a><a href="/product/soft-bra"></a>',
    "POST /home/section/home_categories": '<a href="/category/tops">Tops</a><a href="/product/net-top"></a>',
    "GET /category/padded-bra": (
        '<a href="/product/soft-bra"></a><ul class="pagination"><a href="?page=2">2</a></ul>'
    ),
    "GET /category/padded-bra?page=2": '<a href="/product/cup-bra"></a>',
    "GET /category/panty": '<a href="/product/lace-panty"></a><a href="/product/soft-bra"></a>',
    "GET /category/nightwear": 500,
    "GET /search": '<a href="/product/empty-page"></a><ul class="pagination"><a href="?page=3">3</a></ul>',
    "GET /search?page=2": 403,
    "GET /search?page=3": '<a href="/product/deleted"></a>',
    "GET /sitemap.xml": (
        "<urlset><loc>https://brashopbd.com/product/flaky</loc><loc>https://brashopbd.com/x</loc></urlset>"
    ),
    "GET /product/soft-bra": SOFT_BRA,
    "GET /product/cup-bra": UNREADABLE,
    "GET /product/lace-panty": LACE_PANTY,
    "GET /product/empty-page": "",
    "GET /product/flaky": [500, httpx.ReadTimeout("slow"), "<h1>Flaky</h1>"],
    "GET /product/net-top": NET_TOP,
    "GET /brands": (
        '<a href="/brand/guddi"><img data-src="/img/guddi.svg" alt="Guddi"></a><a href="/brand/guddi">x</a>'
    ),
    "GET /blog": BLOG_INDEX,
    "GET /blog/care-guide": '<h1>Bra Shop care guide</h1><article><p>Wash by hand.</p></article>',
    "GET /blog/fit-guide": FIT_POST,
    "GET /faq": FAQ,
    "GET /return-policy": '<section class="mb-4"><p>Return it to Bra Shop.</p></section>',
    "GET /terms": "<p>no known container</p>",
    "GET /img/sale.jpg": b"sale",
    "GET /img/sale-phone.jpg": b"sale-phone",
    "GET /img/panty.png": b"panty",
    "GET /img/night.webp": 500,
    "GET /img/care.webp": b"care",
    "GET /img/fit.jpg": b"fit",
    "GET /img/guddi.svg": b"<svg></svg>",
    "GET /img/soft-1.webp": b"soft-1",
    "GET /img/soft-2": [500, b"soft-2"],
}
