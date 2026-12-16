import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { HomeSection, ProductCard } from '../../core/api.types';
import { CatalogService, ProductQuery, SortKey } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { ProductGridComponent } from '../../shared/product-grid';
import { appendUnique, hasMore } from './load-more';

const DEFAULT_LIMIT = 20;

/** D1 "More to love": product grid with a page-based "Load more" button. */
@Component({
  selector: 'sc-more-to-love',
  imports: [ProductGridComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (first.isLoading() || items().length) {
      <section class="mt-8 sm:mt-10" [attr.aria-label]="section().title_en || 'More to love'">
        <h2 class="section-title border-b-2 border-brand-100 pb-2 text-center">
          {{ section().title_en || 'More to love' }}
        </h2>
        <sc-product-grid [products]="items()" [loading]="first.isLoading()" />
        @if (loadingMore()) {
          <!-- Reserve the next page's space so the footer doesn't jump (CLS). -->
          <div class="mt-3 sm:mt-4"><sc-product-grid [loading]="true" /></div>
        }
        @if (canLoadMore()) {
          <div class="mt-6 flex justify-center">
            <button class="btn-outline min-w-48" [disabled]="loadingMore()" (click)="loadMore()">
              {{ loadingMore() ? 'Loading…' : 'Load more' }}
            </button>
          </div>
        }
      </section>
    }
  `,
})
export class MoreToLoveComponent {
  readonly section = input.required<HomeSection>();
  private readonly catalog = inject(CatalogService);
  private readonly toasts = inject(Toasts);

  private readonly query = computed<ProductQuery>(() => {
    const c = this.section().config;
    return {
      sort: (c.sort as SortKey) ?? 'best_selling',
      limit: c.limit ?? DEFAULT_LIMIT,
      in_stock: true,
    };
  });

  /** Page 1 renders on the server; later pages are appended in the browser. */
  protected readonly first = rxResource({
    params: () => this.query(),
    stream: ({ params }) => this.catalog.products({ ...params, page: 1 }),
  });

  private readonly extra = signal<readonly ProductCard[]>([]);
  private readonly page = signal(1);
  protected readonly loadingMore = signal(false);

  protected readonly items = computed(() =>
    this.first.hasValue() ? appendUnique(this.first.value().items, this.extra()) : [],
  );
  protected readonly canLoadMore = computed(() => {
    if (!this.first.hasValue()) return false;
    const { total } = this.first.value().meta;
    return hasMore(this.page(), this.query().limit ?? DEFAULT_LIMIT, total);
  });

  protected async loadMore(): Promise<void> {
    if (this.loadingMore()) return;
    const next = this.page() + 1;
    this.loadingMore.set(true);
    try {
      const res = await firstValueFrom(this.catalog.products({ ...this.query(), page: next }));
      this.extra.update((list) => appendUnique(list, res.items));
      this.page.set(next);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.loadingMore.set(false);
    }
  }
}
