import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';

const SITE = 'SheCozy';
const DEFAULT_DESCRIPTION =
  'SheCozy - comfortable bras, panties, nightwear and shapewear delivered discreetly across Bangladesh. Cash on delivery.';

@Injectable({ providedIn: 'root' })
export class Seo {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  set(pageTitle: string | null, description?: string | null, image?: string | null): void {
    const full = pageTitle
      ? `${pageTitle} | ${SITE}`
      : `${SITE} - Lingerie & Nightwear Online in Bangladesh`;
    const desc = (description || DEFAULT_DESCRIPTION).slice(0, 300);
    this.title.setTitle(full);
    this.meta.updateTag({ name: 'description', content: desc });
    this.meta.updateTag({ property: 'og:title', content: full });
    this.meta.updateTag({ property: 'og:description', content: desc });
    this.meta.updateTag({ property: 'og:site_name', content: SITE });
    if (image) this.meta.updateTag({ property: 'og:image', content: image });
  }
}
