import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';

import { errorMessage } from '../../core/api';
import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { PaginationComponent } from '../../shared/pagination';
import { ProductGridComponent } from '../../shared/product-grid';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';

const PAGE_SIZE = 24;

@Component({
  selector: 'sc-collection-page',
  imports: [ProductGridComponent, PaginationComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-4 sm:py-6">
      @if (data.error()) {
        <sc-error [message]="errorText()" (retry)="data.reload()" />
      } @else {
        @if (collection()?.banner_url) {
          <img
            [src]="collection()!.banner_url"
            [alt]="collection()!.name"
            class="mb-5 aspect-[16/5] w-full rounded-lg object-cover"
          />
        }
        <h1 class="mb-4 text-xl font-bold sm:text-2xl">{{ collection()?.name ?? 'Collection' }}</h1>
        @if (data.hasValue() && !collection()?.products?.length) {
          <sc-empty title="This collection is empty right now" ctaLink="/shop" />
        } @else {
          <sc-product-grid
            [products]="collection()?.products ?? []"
            [loading]="data.isLoading()"
            [priorityCount]="5"
          />
          <sc-pagination
            [page]="currentPage()"
            [total]="total()"
            [limit]="pageSize"
            (pageChange)="goToPage($event)"
          />
        }
      }
    </div>
  `,
})
export class CollectionPage {
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  readonly slug = input.required<string>();
  readonly page = input<string>();

  protected readonly pageSize = PAGE_SIZE;
  protected readonly currentPage = computed(() => Math.max(1, Number(this.page()) || 1));
  protected readonly data = rxResource({
    params: () => ({ slug: this.slug(), page: this.currentPage() }),
    stream: ({ params }) => this.catalog.collection(params.slug, params.page),
  });
  protected readonly collection = computed(() =>
    this.data.hasValue() ? this.data.value().items : null,
  );
  protected readonly total = computed(() =>
    this.data.hasValue() ? this.data.value().meta.total : 0,
  );
  protected readonly errorText = computed(() => errorMessage(this.data.error()));

  constructor() {
    const seo = inject(Seo);
    effect(() => seo.set(this.collection()?.name ?? 'Collection'));
  }

  protected goToPage(n: number): void {
    void this.router.navigate([], {
      queryParams: { page: n > 1 ? n : null },
      queryParamsHandling: 'merge',
    });
  }
}
