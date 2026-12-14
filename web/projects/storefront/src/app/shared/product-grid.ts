import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { ProductCard } from '../core/api.types';
import { ProductCardComponent } from './product-card';

@Component({
  selector: 'sc-product-grid',
  imports: [ProductCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
      [class.xl:grid-cols-5]="dense()"
    >
      @if (loading()) {
        @for (i of skeletons; track i) {
          <div class="overflow-hidden rounded-lg border border-line">
            <div class="skeleton aspect-[3/4] rounded-none"></div>
            <div class="space-y-2 p-2.5">
              <div class="skeleton h-3.5 w-11/12"></div>
              <div class="skeleton h-3.5 w-1/2"></div>
            </div>
          </div>
        }
      } @else {
        @for (p of products(); track p.id; let i = $index) {
          <sc-product-card [product]="p" [priority]="i < priorityCount()" />
        }
      }
    </div>
  `,
})
export class ProductGridComponent {
  readonly products = input<ProductCard[]>([]);
  readonly loading = input(false);
  readonly dense = input(true);
  /** First N images are LCP candidates; mark them priority. */
  readonly priorityCount = input(0);
  protected readonly skeletons = Array.from({ length: 10 }, (_, i) => i);
}
