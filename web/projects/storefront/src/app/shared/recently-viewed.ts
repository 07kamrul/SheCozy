import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { orderByIds } from '../core/id-list';
import { RecentlyViewedStore } from '../core/recently-viewed.store';
import { CatalogService } from '../core/services';
import { TPipe } from '../core/t.pipe';
import { ProductCardComponent } from './product-card';

/** "Recently viewed" strip; products are fetched by id and shown in view order. */
@Component({
  selector: 'sc-recently-viewed',
  imports: [ProductCardComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (items().length) {
      <section class="mt-8" aria-labelledby="recent-heading">
        <h2 id="recent-heading" class="section-title">{{ 'product.recentlyViewed' | t }}</h2>
        <div class="flex gap-3 overflow-x-auto pb-2">
          @for (p of items(); track p.id) {
            <div class="w-40 shrink-0 sm:w-48"><sc-product-card [product]="p" [quickActions]="false" /></div>
          }
        </div>
      </section>
    }
  `,
})
export class RecentlyViewedComponent {
  private readonly catalog = inject(CatalogService);
  private readonly store = inject(RecentlyViewedStore);

  readonly excludeId = input<number | null>(null);

  private readonly ids = computed(() => this.store.ids().filter((id) => id !== this.excludeId()));
  private readonly resource = rxResource({
    params: () => (this.ids().length ? this.ids() : undefined),
    stream: ({ params }) => this.catalog.products({ ids: params, limit: params.length }),
    defaultValue: { items: [], meta: { page: 1, limit: 0, total: 0 } },
  });

  protected readonly items = computed(() =>
    this.resource.hasValue() ? orderByIds(this.resource.value().items, this.ids()) : [],
  );
}
