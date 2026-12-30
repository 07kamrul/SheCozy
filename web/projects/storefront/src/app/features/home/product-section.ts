import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { HomeSection } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService, SortKey } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { ProductCardComponent } from '../../shared/product-card';
import { ProductGridComponent } from '../../shared/product-grid';

const DEFAULT_LIMIT = 10;

/** A home section that renders a product grid/carousel from its admin config. */
@Component({
  selector: 'sc-product-section',
  imports: [RouterLink, ProductGridComponent, ProductCardComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = section();
    @if (products.isLoading() || items().length) {
      <section class="mt-8 sm:mt-10">
        <div class="mb-4 flex items-end justify-between border-b-2 border-brand-100">
          <h2 class="section-title -mb-0.5 border-b-2 border-brand-500 pb-2">
            @if (s.type === 'flash_deal') {
              <span aria-hidden="true">⚡</span>
            }
            {{ i18n.pick(s.title_en || '', s.title_bn) }}
          </h2>
          <a
            [routerLink]="viewAllLink()"
            [queryParams]="viewAllParams()"
            class="pb-2 text-sm font-semibold text-brand-600 hover:underline"
            >{{ (s.config.category ? 'home.seeMore' : 'home.viewAll') | t }} →</a
          >
        </div>
        @if (s.type === 'product_carousel' || s.type === 'flash_deal') {
          <div
            class="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-2 sm:-mx-4 sm:px-4"
          >
            @for (p of items(); track p.id) {
              <div class="w-40 shrink-0 snap-start sm:w-48"><sc-product-card [product]="p" /></div>
            }
          </div>
        } @else {
          <sc-product-grid [products]="items()" [loading]="products.isLoading()" />
        }
      </section>
    }
  `,
})
export class ProductSectionComponent {
  readonly section = input.required<HomeSection>();
  private readonly catalog = inject(CatalogService);
  protected readonly i18n = inject(I18nStore);

  protected readonly products = rxResource({
    params: () => this.section().config,
    stream: ({ params: c }) =>
      this.catalog.products({
        category: c.category ?? null,
        tag: c.tag ?? null,
        sort: (c.sort as SortKey) ?? 'newest',
        limit: c.limit ?? DEFAULT_LIMIT,
        in_stock: true,
        sold: c.sold ?? null,
      }),
  });

  protected readonly items = computed(() =>
    this.products.hasValue() ? this.products.value().items : [],
  );
  protected readonly viewAllLink = computed(() => {
    const c = this.section().config;
    return c.category ? ['/category', c.category] : ['/shop'];
  });
  protected readonly viewAllParams = computed(() => {
    const c = this.section().config;
    return { ...(c.tag ? { tag: c.tag } : {}), ...(c.sort ? { sort: c.sort } : {}) };
  });
}
