import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Grey stand-in with the shape of a product card, shown while products load. */
@Component({
  selector: 'sc-product-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'card block p-2', 'aria-hidden': 'true' },
  template: `
    <div class="skeleton aspect-[3/4] rounded-md"></div>
    <div class="skeleton mt-3 h-4 w-10/12"></div>
    <div class="skeleton mt-3 h-4 w-5/12"></div>
    <div class="skeleton mt-3 h-11 rounded-full"></div>
  `,
})
export class ProductSkeletonComponent {}
