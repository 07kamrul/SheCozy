import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

import { FaqGroup, ProductDetail } from './api.types';
import { BUILT_IN_LOGO, Brand, DEFAULT_BRAND } from './brand';
import type { DayRange } from './delivery.store';

export type JsonLd = Readonly<Record<string, unknown>>;
export interface Crumb {
  name: string;
  path: string;
}

const CONTEXT = 'https://schema.org';
const CURRENCY = 'BDT';
const HOME: Crumb = { name: 'Home', path: '/' };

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

/** Where a page is, from the home page down. Search engines read the English pages, so it is in English. */
export function breadcrumbJsonLd(origin: string, crumbs: readonly Crumb[]): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: [HOME, ...crumbs].map((c, i) => ({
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
    ...(cat ? [{ name: cat.name_en, path: `/category/${cat.slug}` }] : []),
    { name: p.name_en, path: `/product/${p.slug}` },
  ];
}

/** What the shop promises with a product. */
export interface OfferTerms {
  /** Days after delivery to ask for a return, or null when the item cannot come back. */
  returnDays: number | null;
  /** As set in admin under Shipping zones, or null while unknown. */
  deliveryDays: DayRange | null;
}

function shippingJsonLd(days: DayRange | null | undefined): JsonLd {
  return {
    '@type': 'OfferShippingDetails',
    shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'BD' },
    ...(days
      ? {
          deliveryTime: {
            '@type': 'ShippingDeliveryTime',
            transitTime: {
              '@type': 'QuantitativeValue',
              minValue: days.min,
              maxValue: days.max,
              unitCode: 'DAY',
            },
          },
        }
      : {}),
  };
}

function returnPolicyJsonLd(days: number | null): JsonLd {
  const policy = { '@type': 'MerchantReturnPolicy', applicableCountry: 'BD' };
  if (days === null)
    return { ...policy, returnPolicyCategory: `${CONTEXT}/MerchantReturnNotPermitted` };
  return {
    ...policy,
    returnPolicyCategory: `${CONTEXT}/MerchantReturnFiniteReturnWindow`,
    merchantReturnDays: days,
  };
}

export function productJsonLd(
  origin: string,
  p: ProductDetail,
  brand: Brand = DEFAULT_BRAND,
  terms?: OfferTerms,
): JsonLd {
  const price = (v: string) => Number(v).toFixed(2);
  const availability = `${CONTEXT}/${p.in_stock ? 'InStock' : 'OutOfStock'}`;
  const url = abs(origin, `/product/${p.slug}`);
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const priceValidUntil = nextYear.toISOString().slice(0, 10);
  const base = {
    priceCurrency: CURRENCY,
    availability,
    url,
    itemCondition: `${CONTEXT}/NewCondition`,
    priceValidUntil,
    seller: { '@type': 'Organization', name: brand.name_en },
    shippingDetails: shippingJsonLd(terms?.deliveryDays),
    ...(terms ? { hasMerchantReturnPolicy: returnPolicyJsonLd(terms.returnDays) } : {}),
  };
  const offers =
    p.price_min !== p.price_max
      ? {
          '@type': 'AggregateOffer',
          lowPrice: price(p.price_min),
          highPrice: price(p.price_max),
          offerCount: p.variants.length || 1,
          ...base,
        }
      : { '@type': 'Offer', price: price(p.price_min), ...base };
  const rawDescription =
    p.seo_description ||
    p.short_description ||
    (p.description_html ? stripHtml(p.description_html) : '') ||
    p.name_en;
  const description = rawDescription.slice(0, 500);
  const primaryCategory = p.categories[0]?.name_en;
  return {
    '@context': CONTEXT,
    '@type': 'Product',
    name: p.name_en,
    url,
    image: p.images.map((i) => abs(origin, i.url)),
    description,
    ...(primaryCategory ? { category: primaryCategory } : {}),
    ...(p.variants[0]?.sku ? { sku: p.variants[0].sku } : {}),
    brand: { '@type': 'Brand', name: p.brand?.name || brand.name_en },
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

export interface ArticleInput {
  slug: string;
  title: string;
  excerpt?: string | null;
  seo_description?: string | null;
  cover_url?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
}

export function articleJsonLd(
  origin: string,
  post: ArticleInput,
  brand: Brand = DEFAULT_BRAND,
): JsonLd {
  const url = abs(origin, `/blog/${post.slug}`);
  return {
    '@context': CONTEXT,
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.seo_description || post.excerpt || post.title,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(post.cover_url ? { image: [abs(origin, post.cover_url)] } : {}),
    ...(post.published_at ? { datePublished: post.published_at } : {}),
    ...(post.updated_at || post.published_at
      ? { dateModified: post.updated_at ?? post.published_at }
      : {}),
    author: { '@type': 'Organization', name: brand.name_en, url: origin },
    publisher: {
      '@type': 'Organization',
      name: brand.name_en,
      logo: { '@type': 'ImageObject', url: abs(origin, brand.logo_url || BUILT_IN_LOGO) },
    },
  };
}

export interface ListItemInput {
  name: string;
  path: string;
}

export function itemListJsonLd(
  origin: string,
  name: string,
  items: readonly ListItemInput[],
): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      url: abs(origin, item.path),
    })),
  };
}

function contactPoint({ phone, email }: Brand): JsonLd {
  if (!phone && !email) return {};
  return {
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      areaServed: 'BD',
      ...(phone ? { telephone: phone } : {}),
      ...(email ? { email } : {}),
    },
  };
}

export function organizationJsonLd(
  origin: string,
  socialLinks: readonly string[],
  brand: Brand = DEFAULT_BRAND,
): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'OnlineStore',
    name: brand.name_en,
    url: origin,
    logo: abs(origin, brand.logo_url || BUILT_IN_LOGO),
    areaServed: 'BD',
    sameAs: socialLinks.filter((l) => /^https?:\/\//i.test(l)),
    ...contactPoint(brand),
    ...(brand.address ? { address: brand.address } : {}),
  };
}

export function websiteJsonLd(origin: string, brand: Brand = DEFAULT_BRAND): JsonLd {
  return {
    '@context': CONTEXT,
    '@type': 'WebSite',
    name: brand.name_en,
    url: origin,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${origin}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

/** Signs that a saved text has by their HTML name. */
const SIGNS: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

/** The words of a formatted text. */
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (name) => SIGNS[name])
    .replace(/\s+/g, ' ')
    .trim();
}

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
