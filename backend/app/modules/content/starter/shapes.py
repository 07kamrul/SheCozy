"""Shapes of the shop's own starter texts."""

from dataclasses import dataclass


@dataclass(frozen=True)
class StarterPage:
    slug: str
    title_en: str
    title_bn: str
    seo_description: str
    content_en: str
    content_bn: str


@dataclass(frozen=True)
class StarterFaq:
    group: str
    question_en: str
    answer_en: str
    question_bn: str
    answer_bn: str


@dataclass(frozen=True)
class StarterPost:
    slug: str
    title: str
    excerpt: str
    category_slug: str
    content_html: str
