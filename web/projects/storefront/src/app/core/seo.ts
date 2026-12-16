import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { Router } from '@angular/router';

const SITE = 'SheCozy';
const DEFAULT_DESCRIPTION =
  'SheCozy - comfortable bras, panties, nightwear and shapewear delivered discreetly across Bangladesh. Cash on delivery.';
const DEFAULT_OG_IMAGE = '/icons/icon-512.png';

/** Path without query string or fragment, so filtered/paged URLs share one canonical. */
export function canonicalPath(url: string): string {
  const path = url.split(/[?#]/)[0];
  return path === '' ? '/' : path;
}

@Injectable({ providedIn: 'root' })
export class Seo {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly router = inject(Router);

  set(pageTitle: string | null, description?: string | null, image?: string | null): void {
    const full = pageTitle
      ? `${pageTitle} | ${SITE}`
      : `${SITE} - Lingerie & Nightwear Online in Bangladesh`;
    const desc = (description || DEFAULT_DESCRIPTION).slice(0, 300);
    const origin = this.doc.location?.origin ?? '';
    const canonical = origin + canonicalPath(this.router.url);
    this.title.setTitle(full);
    this.meta.updateTag({ name: 'description', content: desc });
    this.meta.updateTag({ property: 'og:title', content: full });
    this.meta.updateTag({ property: 'og:description', content: desc });
    this.meta.updateTag({ property: 'og:site_name', content: SITE });
    this.meta.updateTag({ property: 'og:url', content: canonical });
    this.meta.updateTag({ property: 'og:image', content: image || origin + DEFAULT_OG_IMAGE });
    this.setCanonical(canonical);
  }

  private setCanonical(href: string): void {
    let link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.doc.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.doc.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }
}
