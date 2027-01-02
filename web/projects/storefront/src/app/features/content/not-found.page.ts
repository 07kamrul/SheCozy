import { ChangeDetectionStrategy, Component, RESPONSE_INIT, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NumPipe } from '../../core/format';
import { Seo } from '../../core/seo';
import { TPipe } from '../../core/t.pipe';

@Component({
  selector: 'sc-not-found-page',
  imports: [NumPipe, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex min-h-[80vh] flex-col items-center justify-center bg-linear-to-br from-brand-100 via-white to-brand-100 px-4 py-14 text-center"
    >
      <p class="badge border border-line bg-white px-4 text-brand-500">{{ 404 | num }}</p>
      <h1 class="mt-4 max-w-lg text-4xl sm:text-5xl">{{ 'missing.title' | t }}</h1>
      <p class="mt-4 max-w-md text-muted">{{ 'missing.text' | t }}</p>
      <div class="mt-6 flex flex-wrap justify-center gap-3">
        <a routerLink="/" class="btn-primary">{{ 'missing.home' | t }}</a>
        <a routerLink="/shop" class="btn-outline">{{ 'catalog.browse' | t }}</a>
      </div>
    </div>
  `,
})
export class NotFoundPage {
  constructor() {
    const title = { en: 'Page not found', bn: 'পৃষ্ঠাটি পাওয়া যায়নি' };
    inject(Seo).set(title, null, null, { robots: 'noindex, nofollow' });
    // Return a real 404 status during SSR so search engines don't index soft-404s.
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = 404;
  }
}
