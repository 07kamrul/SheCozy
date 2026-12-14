import { ChangeDetectionStrategy, Component, RESPONSE_INIT, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Seo } from '../../core/seo';

@Component({
  selector: 'sc-not-found-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc flex flex-col items-center py-16 text-center">
      <p class="text-6xl font-bold text-brand-500">404</p>
      <h1 class="mt-3 text-2xl font-bold">We couldn't find that page</h1>
      <p class="mt-2 max-w-md text-muted">
        The link may be old or the product may no longer be available.
      </p>
      <div class="mt-6 flex gap-3">
        <a routerLink="/" class="btn-primary">Go home</a>
        <a routerLink="/shop" class="btn-outline">Shop all</a>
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
