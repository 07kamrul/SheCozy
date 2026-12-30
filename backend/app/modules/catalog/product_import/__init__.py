"""Adds many products at once from the shop's own spreadsheet and photos."""

from app.modules.catalog.product_import.saving import import_products
from app.modules.catalog.product_import.template import template_csv

__all__ = ["import_products", "template_csv"]
