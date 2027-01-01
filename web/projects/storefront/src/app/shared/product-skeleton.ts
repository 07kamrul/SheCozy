import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Grey stand-in with the shape of a product card, shown while products load. */
@Component({
  selector: 'sc-product-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block rounded-[4px] border border-[#f0f0f3] bg-white p-2', 'aria-hidden': 'true' },
  template: `
    <div class="skeleton aspect-square rounded-[4px]"></div>
    <div class="skeleton mt-2.5 h-4 w-5/12"></div>
    <div class="skeleton mt-2 h-3.5 w-11/12"></div>
    <div class="skeleton mt-1 h-3.5 w-8/12"></div>
  `,
})
export class ProductSkeletonComponent {}
