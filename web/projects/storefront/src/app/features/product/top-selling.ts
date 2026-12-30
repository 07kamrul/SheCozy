import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { ProductCard } from '../../core/api.types';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';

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
  imports: [RouterLink, TPipe, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (products.isLoading() || items().length) {
      <section class="card p-5" aria-labelledby="top-selling-heading">
        <h2 id="top-selling-heading" class="mb-4 text-xl">{{ 'header.bestSellers' | t }}</h2>
        <ul class="space-y-4">
          @if (products.isLoading()) {
            @for (i of skeletons; track i) {
              <li class="flex gap-3">
                <div class="skeleton h-20 w-15 shrink-0"></div>
                <div class="flex-1 space-y-2 pt-1">
                  <div class="skeleton h-3"></div>
                  <div class="skeleton h-3 w-1/2"></div>
                </div>
              </li>
            }
          } @else {
            @for (p of items(); track p.id) {
              <li>
                <a [routerLink]="['/product', p.slug]" class="group flex items-center gap-3">
                  <img
                    [src]="p.image_url || placeholder"
                    alt=""
                    class="h-20 w-15 shrink-0 rounded-lg bg-brand-50 object-cover"
                    loading="lazy"
                  />
                  <span class="min-w-0 text-sm">
                    <span class="line-clamp-2 transition group-hover:text-brand-600">{{
                      i18n.pick(p.name_en, p.name_bn)
                    }}</span>
                    <span class="mt-0.5 block font-semibold text-brand-600">{{
                      p.price | taka
                    }}</span>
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
  protected readonly i18n = inject(I18nStore);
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
    this.products.hasValue()
      ? topSellingExcluding(this.products.value().items, this.excludeId())
      : [],
  );
}
