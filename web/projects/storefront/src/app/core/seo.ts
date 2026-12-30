import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { Router } from '@angular/router';

import { BUILT_IN_SHARE_IMAGE, Brand, BrandStore, withStoreName } from './brand';

const MAX_DESCRIPTION = 300;

interface PageMeta {
  title: string | null;
  description?: string | null;
  image?: string | null;
  path: string;
}

/** Path without query string or fragment, so filtered/paged URLs share one canonical. */
export function canonicalPath(url: string): string {
  const path = url.split(/[?#]/)[0];
  return path === '' ? '/' : path;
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
  set(title: string | null, description?: string | null, image?: string | null): void {
    this.page.set({ title, description, image, path: canonicalPath(this.router.url) });
  }

  private render(page: PageMeta, brand: Brand): void {
    const named = (text: string): string => withStoreName(text, brand.name_en);
    const full = page.title ? this.withSuffix(named(page.title), brand.name_en) : named(brand.seo_title);
    const description = named(page.description || brand.seo_description).slice(0, MAX_DESCRIPTION);
    const origin = this.doc.location?.origin ?? '';
    const canonical = origin + page.path;
    const image = page.image || brand.share_image_url || BUILT_IN_SHARE_IMAGE;
    this.title.setTitle(full);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ name: 'apple-mobile-web-app-title', content: brand.name_en });
    this.meta.updateTag({ property: 'og:title', content: full });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:site_name', content: brand.name_en });
    this.meta.updateTag({ property: 'og:url', content: canonical });
    this.meta.updateTag({ property: 'og:image', content: absolute(origin, image) });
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
