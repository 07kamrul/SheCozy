import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Soft blush shimmer stand-in matching the 4:5 editorial product card geometry. */
@Component({
  selector: 'sc-product-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block overflow-hidden rounded-2xl border border-line/50 bg-white p-2.5 shadow-sm',
    'aria-hidden': 'true',
  },
  template: `
    <div class="skeleton aspect-[4/5] rounded-xl"></div>
    <div class="skeleton mt-3 h-3.5 w-11/12 rounded-full"></div>
    <div class="skeleton mt-1.5 h-3.5 w-8/12 rounded-full"></div>
    <div class="skeleton mt-3 h-4 w-5/12 rounded-full"></div>
  `,
})
export class ProductSkeletonComponent {}
