"""What a scrape found, and the JSON files it goes into."""

from __future__ import annotations

import json
from collections import Counter
from dataclasses import dataclass, fields
from pathlib import Path
from typing import Any

from scripts.scrape_source import Row


@dataclass(frozen=True)
class Scrape:
    """Everything found on the source shop. Each field becomes a JSON file with that name."""

    categories: list[Row]
    brands: list[Row]
    products: list[Row]
    banners: list[Row]
    blogs: list[Row]
    pages: list[Row]
    faqs: list[Row]
    failed_products: list[Row]


def write_results(data_dir: Path, scrape: Scrape, image_stats: dict[str, int]) -> dict[str, Any]:
    """Write all files into data_dir and return the report."""
    for field in fields(scrape):
        # Explicit UTF-8 for Bengali/৳ compatibility across OSes
        text = json.dumps(getattr(scrape, field.name), indent=2, ensure_ascii=False)
        (data_dir / f"{field.name}.json").write_text(text, encoding="utf-8")
    report = _report(scrape, image_stats)
    (data_dir / "scrape_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def _report(scrape: Scrape, image_stats: dict[str, int]) -> dict[str, Any]:
    return {
        "categories": len(scrape.categories),
        "brands": len(scrape.brands),
        "products": len(scrape.products),
        "failed_products": len(scrape.failed_products),
        "failed_reasons": dict(Counter(failed["reason"] for failed in scrape.failed_products)),
        "featured_products": sum(1 for product in scrape.products if product["is_featured"]),
        "best_selling_products": sum(1 for product in scrape.products if product["best_seller_rank"]),
        "banners": len(scrape.banners),
        "blogs": len(scrape.blogs),
        "faqs": len(scrape.faqs),
        "pages": len(scrape.pages),
        "images": image_stats,
    }
