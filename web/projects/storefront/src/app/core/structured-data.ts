import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

import { FaqGroup, ProductDetail } from './api.types';

export type JsonLd = Readonly<Record<string, unknown>>;
export interface Crumb {
  name: string;
  path: string;
}

const CONTEXT = 'https://schema.org';
const CURRENCY = 'BDT';
const SITE_NAME = 'SheCozy';

/** JSON for an inline <script>: `<`, `>`, `&` and line separators can never close the tag. */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const abs = (origin: string, path: string): string =>
  /^https?:\/\//i.test(path) ? path : origin + (path.startsWith('/') ? path : '/' + path);

export function breadcrumbJsonLd(origin: string, crumbs: readonly Crumb[]): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: abs(origin, c.path),
    })),
  };
}

export function productBreadcrumbs(p: ProductDetail): Crumb[] {
  const cat = p.categories[0];
  return [
    { name: 'Home', path: '/' },
    ...(cat ? [{ name: cat.name_en, path: `/category/${cat.slug}` }] : []),
    { name: p.name_en, path: `/product/${p.slug}` },
  ];
}

export function productJsonLd(origin: string, p: ProductDetail): JsonLd {
  const price = (v: string) => Number(v).toFixed(2);
  const availability = `${CONTEXT}/${p.in_stock ? 'InStock' : 'OutOfStock'}`;
  const url = abs(origin, `/product/${p.slug}`);
  const base = { priceCurrency: CURRENCY, availability, url };
  const offers =
    p.price_min !== p.price_max
      ? { '@type': 'AggregateOffer', lowPrice: price(p.price_min), highPrice: price(p.price_max), offerCount: p.variants.length || 1, ...base }
      : { '@type': 'Offer', price: price(p.price_min), ...base };
  return {
    '@context': CONTEXT,
    '@type': 'Product',
    name: p.name_en,
    url,
    image: p.images.map((i) => i.url),
    description: p.short_description || p.seo_description || p.name_en,
    ...(p.variants[0]?.sku ? { sku: p.variants[0].sku } : {}),
    ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand.name } } : {}),
    offers,
    ...(p.review_count > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(p.avg_rating),
            reviewCount: p.review_count,
          },
        }
      : {}),
  };
}

export function organizationJsonLd(origin: string, socialLinks: readonly string[]): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'Organization',
    name: SITE_NAME,
    url: origin,
    logo: abs(origin, '/logo.svg'),
    sameAs: socialLinks.filter((l) => /^https?:\/\//i.test(l)),
  };
}

export function websiteJsonLd(origin: string): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'WebSite',
    name: SITE_NAME,
    url: origin,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${origin}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

const stripHtml = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function faqJsonLd(groups: readonly FaqGroup[]): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'FAQPage',
    mainEntity: groups.flatMap((g) =>
      g.items.map((i) => ({
        '@type': 'Question',
        name: i.question_en,
        acceptedAnswer: { '@type': 'Answer', text: stripHtml(i.answer_en) },
      })),
    ),
  };
}

/** Renders JSON-LD as `<script type="application/ld+json">` (works during SSR). */
@Injectable({ providedIn: 'root' })
export class StructuredData {
  private readonly doc = inject(DOCUMENT);

  get origin(): string {
    return this.doc.location?.origin ?? '';
  }

  /** Sets (or with `null` removes) the script identified by `key`. */
  set(key: string, data: JsonLd | null): void {
    const id = `ld-${key}`;
    const existing = this.doc.getElementById(id);
    if (!data) {
      existing?.remove();
      return;
    }
    const script = existing ?? this.doc.createElement('script');
    script.setAttribute('type', 'application/ld+json');
    script.setAttribute('id', id);
    script.textContent = serializeJsonLd(data);
    if (!existing) this.doc.head.appendChild(script);
  }
}
