import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { ProductCard } from '../../core/api.types';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';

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
      <section
        class="rounded-3xl border border-line/60 bg-white shadow-sm"
        aria-labelledby="top-selling-heading"
      >
        <div class="border-b border-line/55 px-5 py-3.5">
          <h2 id="top-selling-heading" class="font-serif text-base font-semibold text-plum">
            {{ i18n.locale() === 'bn' ? 'বেস্ট সেলার' : 'Top Selling' }}
          </h2>
        </div>
        <ul class="divide-y divide-line/45 px-5">
          @if (products.isLoading()) {
            @for (i of skeletons; track i) {
              <li class="flex gap-3 py-3.5">
                <div class="skeleton h-20 w-16 shrink-0 rounded-xl"></div>
                <div class="flex-1 space-y-2 pt-1">
                  <div class="skeleton h-3 rounded-full"></div>
                  <div class="skeleton h-3 w-1/2 rounded-full"></div>
                </div>
              </li>
            }
          } @else {
            @for (p of items(); track p.id) {
              <li class="py-3.5">
                <a [routerLink]="['/product', p.slug]" class="group flex items-center gap-3">
                  <img
                    [src]="p.image_url || placeholder"
                    alt=""
                    class="h-20 w-16 shrink-0 rounded-xl bg-brand-50 object-cover"
                    loading="lazy"
                  />
                  <span class="min-w-0 text-[13px]">
                    <span
                      class="line-clamp-2 font-semibold text-plum transition group-hover:text-brand-500"
                      >{{ i18n.pick(p.name_en, p.name_bn) }}</span
                    >
                    <span class="mt-1 block font-bold text-brand-500 tabular-nums">{{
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
