import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ProductCard } from '../core/api.types';
import { ProductCardComponent } from './product-card';

const DEFAULT_PLACEHOLDERS = 10;

/** Product cards in two to five columns, or grey stand-ins of the same shape while they load. */
@Component({
  selector: 'sc-product-grid',
  imports: [ProductCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-9 lg:grid-cols-4"
      [class.xl:grid-cols-5]="dense()"
    >
      @if (loading()) {
        @for (i of skeletons(); track i) {
          <div>
            <div class="skeleton aspect-[3/4] rounded-xl"></div>
            <div class="skeleton mt-3 h-4 w-10/12"></div>
            <div class="skeleton mt-3 h-4 w-5/12"></div>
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
  readonly products = input<readonly ProductCard[]>([]);
  readonly loading = input(false);
  readonly dense = input(true);
  /** First N images are LCP candidates; mark them priority. */
  readonly priorityCount = input(0);
  /** How many stand-ins to draw while loading. */
  readonly expected = input(DEFAULT_PLACEHOLDERS);
  protected readonly skeletons = computed(() =>
    Array.from({ length: this.expected() }, (_, i) => i),
  );
}
