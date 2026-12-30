import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { orderByIds } from '../core/id-list';
import { RecentlyViewedStore } from '../core/recently-viewed.store';
import { CatalogService } from '../core/services';
import { TPipe } from '../core/t.pipe';
import { ProductRowComponent } from './product-row';

/** "Recently viewed" strip; products are fetched by id and shown in view order. */
@Component({
  selector: 'sc-recently-viewed',
  imports: [ProductRowComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (items().length) {
      <section class="mt-14 sm:mt-20" aria-labelledby="recent-heading">
        <h2 id="recent-heading" class="section-title">{{ 'product.recentlyViewed' | t }}</h2>
        <sc-product-row [products]="items()" [label]="'product.recentlyViewed' | t" />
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
