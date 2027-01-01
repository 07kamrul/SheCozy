import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

import { ProductCard } from '../core/api.types';
import { ProductCardComponent } from './product-card';
import { ProductSkeletonComponent } from './product-skeleton';

const DEFAULT_PLACEHOLDERS = 12;

/** Editorial luxury product grid: 2 mobile, 3 md, 4 lg, 5 xl (3 lg / 4 xl beside filters). */
@Component({
  selector: 'sc-product-grid',
  imports: [ProductCardComponent, ProductSkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 lg:gap-5" [class]="columns()">
      @if (loading()) {
        @for (i of skeletons(); track i) {
          <sc-product-skeleton />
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
  /** Next to something else, e.g. the filters, there is room for fewer columns. */
  readonly beside = input(false, { transform: booleanAttribute });
  /** First N images are LCP candidates; mark them priority. */
  readonly priorityCount = input(0);
  /** How many stand-ins to draw while loading. */
  readonly expected = input(DEFAULT_PLACEHOLDERS);
  protected readonly columns = computed(() => {
    if (this.beside()) return 'lg:grid-cols-3 xl:grid-cols-4';
    return 'lg:grid-cols-4 xl:grid-cols-5';
  });
  protected readonly skeletons = computed(() =>
    Array.from({ length: this.expected() }, (_, i) => i),
  );
}
