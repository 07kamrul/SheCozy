import { ChangeDetectionStrategy, Component, RESPONSE_INIT, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Seo } from '../../core/seo';
import { TPipe } from '../../core/t.pipe';
import { GarmentIconComponent } from '../../shared/garment-icon';

@Component({
  selector: 'sc-not-found-page',
  imports: [GarmentIconComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc flex flex-col items-center py-14 text-center sm:py-20">
      <span
        class="flex h-44 w-36 items-center justify-center rounded-[50%_50%_1rem_1rem/40%_40%_1rem_1rem] bg-brand-100 text-brand-400"
      >
        <sc-garment-icon slug="bow" class="size-20" />
      </span>
      <h1 class="mt-7 text-3xl sm:text-4xl">{{ 'missing.title' | t }}</h1>
      <p class="mt-3 max-w-md text-muted">{{ 'missing.text' | t }}</p>
      <div class="mt-7 flex flex-wrap justify-center gap-3">
        <a routerLink="/shop" class="btn-primary">{{ 'catalog.browse' | t }}</a>
        <a routerLink="/" class="btn-outline">{{ 'missing.home' | t }}</a>
      </div>
    </div>
  `,
})
export class NotFoundPage {
  constructor() {
    inject(Seo).set('Page not found');
    // Return a real 404 status during SSR so search engines don't index soft-404s.
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = 404;
  }
}
