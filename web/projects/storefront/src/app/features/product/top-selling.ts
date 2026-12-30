import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { ProductCard } from '../../core/api.types';
import { TakaPipe } from '../../core/format';
import { CatalogService } from '../../core/services';
import { PLACEHOLDER_IMAGE } from '../../core/brand';

export const TOP_SELLING_COUNT = 6;

export function topSellingExcluding(
  items: readonly ProductCard[],
  excludeId: number,
  count = TOP_SELLING_COUNT,
): ProductCard[] {
  return items.filter((p) => p.id !== excludeId).slice(0, count);
}

/** D3: compact best-seller list for the desktop PDP sidebar. */
@Component({
  selector: 'sc-top-selling',
  imports: [RouterLink, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (products.isLoading() || items().length) {
      <section class="rounded-lg border border-line p-3" aria-labelledby="top-selling-heading">
        <h2 id="top-selling-heading" class="mb-3 text-sm font-bold uppercase tracking-wide">
          Top selling
        </h2>
        <ul class="space-y-3">
          @if (products.isLoading()) {
            @for (i of skeletons; track i) {
              <li class="flex gap-2">
                <div class="skeleton h-16 w-12 shrink-0"></div>
                <div class="flex-1 space-y-2"><div class="skeleton h-3"></div><div class="skeleton h-3 w-1/2"></div></div>
              </li>
            }
          } @else {
            @for (p of items(); track p.id) {
              <li>
                <a [routerLink]="['/product', p.slug]" class="group flex gap-2">
                  <img
                    [src]="p.image_url || placeholder"
                    [alt]="p.name_en"
                    class="h-16 w-12 shrink-0 rounded object-cover"
                    loading="lazy"
                  />
                  <span class="min-w-0 text-sm">
                    <span class="line-clamp-2 group-hover:text-brand-600">{{ p.name_en }}</span>
                    <span class="font-bold text-brand-600">{{ p.price | taka }}</span>
                  </span>
                </a>
              </li>
            }
          }
        </ul>
      </section>
    }
  `,
})
export class TopSellingComponent {
  readonly excludeId = input.required<number>();
  private readonly catalog = inject(CatalogService);
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly skeletons = Array.from({ length: TOP_SELLING_COUNT }, (_, i) => i);

  /** One extra so we still have six after dropping the current product. */
  protected readonly products = rxResource({
    stream: () =>
      this.catalog.products({
        sort: 'best_selling',
        limit: TOP_SELLING_COUNT + 1,
        in_stock: true,
        sold: true,
      }),
  });
  protected readonly items = computed(() =>
    this.products.hasValue() ? topSellingExcluding(this.products.value().items, this.excludeId()) : [],
  );
}
