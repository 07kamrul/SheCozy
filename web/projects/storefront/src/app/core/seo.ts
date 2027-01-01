import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { Router } from '@angular/router';

import { BUILT_IN_SHARE_IMAGE, Brand, BrandStore, withStoreName } from './brand';

const MAX_DESCRIPTION = 160;
const DEFAULT_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1';

export interface ProductSeoMeta {
  price: string;
  currency?: string;
  availability: 'in stock' | 'out of stock';
}

export interface ArticleSeoMeta {
  publishedTime?: string | null;
  modifiedTime?: string | null;
}

export interface SeoOptions {
  type?: 'website' | 'product' | 'article';
  robots?: string;
  imageAlt?: string | null;
  productMeta?: ProductSeoMeta;
  articleMeta?: ArticleSeoMeta;
}

interface PageMeta {
  title: string | null;
  description?: string | null;
  image?: string | null;
  options?: SeoOptions;
  path: string;
}

/** Path without query string or fragment, so filtered/paged URLs share one canonical. */
export function canonicalPath(url: string): string {
  const path = url.split(/[?#]/)[0];
  return path === '' ? '/' : path;
}

/** Trims a meta description cleanly at a word boundary for Google Search snippets (~160 chars). */
export function trimDescription(text: string, max = MAX_DESCRIPTION): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

const absolute = (origin: string, url: string): string => (/^https?:\/\//i.test(url) ? url : origin + url);

/** Page title, description and sharing tags. They follow the store profile when it loads after the page. */
@Injectable({ providedIn: 'root' })
export class Seo {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly brand = inject(BrandStore).brand;
  private readonly page = signal<PageMeta | null>(null);

  constructor() {
    effect(() => {
      const page = this.page();
      if (page) this.render(page, this.brand());
    });
  }

  /** `{store}` in the title or description becomes the shop's name. No title means the home page. */
  set(
    title: string | null,
    description?: string | null,
    image?: string | null,
    options?: SeoOptions,
  ): void {
    this.page.set({ title, description, image, options, path: canonicalPath(this.router.url) });
  }

  private render(page: PageMeta, brand: Brand): void {
    const named = (text: string): string => withStoreName(text, brand.name_en);
    const full = page.title ? this.withSuffix(named(page.title), brand.name_en) : named(brand.seo_title);
    const description = trimDescription(named(page.description || brand.seo_description));
    const origin = this.doc.location?.origin ?? '';
    const canonical = origin + page.path;
    const image = absolute(origin, page.image || brand.share_image_url || BUILT_IN_SHARE_IMAGE);
    const opts = page.options ?? {};
    const ogType = opts.type ?? 'website';
    const robots = opts.robots ?? DEFAULT_ROBOTS;
    const imageAlt = opts.imageAlt ? named(opts.imageAlt) : full;

    this.title.setTitle(full);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ name: 'robots', content: robots });
    this.meta.updateTag({ name: 'apple-mobile-web-app-title', content: brand.name_en });

    // Open Graph
    this.meta.updateTag({ property: 'og:type', content: ogType });
    this.meta.updateTag({ property: 'og:locale', content: 'en_BD' });
    this.meta.updateTag({ property: 'og:title', content: full });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:site_name', content: brand.name_en });
    this.meta.updateTag({ property: 'og:url', content: canonical });
    this.meta.updateTag({ property: 'og:image', content: image });
    this.meta.updateTag({ property: 'og:image:alt', content: imageAlt });

    // Twitter / X Cards
    this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.meta.updateTag({ name: 'twitter:title', content: full });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    this.meta.updateTag({ name: 'twitter:image', content: image });

    // Product-specific OG tags
    if (opts.productMeta) {
      this.meta.updateTag({ property: 'product:price:amount', content: opts.productMeta.price });
      this.meta.updateTag({
        property: 'product:price:currency',
        content: opts.productMeta.currency ?? 'BDT',
      });
      this.meta.updateTag({
        property: 'product:availability',
        content: opts.productMeta.availability,
      });
    } else {
      this.meta.removeTag('property="product:price:amount"');
      this.meta.removeTag('property="product:price:currency"');
      this.meta.removeTag('property="product:availability"');
    }

    // Article-specific OG tags
    if (opts.articleMeta?.publishedTime) {
      this.meta.updateTag({
        property: 'article:published_time',
        content: opts.articleMeta.publishedTime,
      });
    } else {
      this.meta.removeTag('property="article:published_time"');
    }
    if (opts.articleMeta?.modifiedTime) {
      this.meta.updateTag({
        property: 'article:modified_time',
        content: opts.articleMeta.modifiedTime,
      });
    } else {
      this.meta.removeTag('property="article:modified_time"');
    }

    this.setLink('canonical', canonical);
    if (brand.favicon_url) this.setLink('icon', brand.favicon_url);
  }

  /** Search titles written in admin often end with the shop's name already. */
  private withSuffix(title: string, name: string): string {
    return title.includes(name) ? title : `${title} | ${name}`;
  }

  private setLink(rel: string, href: string): void {
    let link = this.doc.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!link) {
      link = this.doc.createElement('link');
      link.setAttribute('rel', rel);
      this.doc.head.appendChild(link);
    }
    link.removeAttribute('type');
    link.setAttribute('href', href);
  }
}
