import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';

import { errorMessage, isNotFound } from '../../core/api';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { bothOf } from '../../core/i18n/message';
import { onceFromServer } from '../../core/page-data';
import { Seo } from '../../core/seo';
import { collectionSeoDescription } from '../../core/seo-copy';
import { CatalogService } from '../../core/services';
import { StructuredData, breadcrumbJsonLd, itemListJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { PageHeadComponent } from '../../shared/page-head';
import { PaginationComponent } from '../../shared/pagination';
import { ProductGridComponent } from '../../shared/product-grid';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { NotFoundPage } from '../content/not-found.page';

const PAGE_SIZE = 24;

@Component({
  selector: 'sc-collection-page',
  imports: [
    EmptyStateComponent,
    ErrorStateComponent,
    NotFoundPage,
    PageHeadComponent,
    PaginationComponent,
    ProductGridComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isMissing()) {
      <sc-not-found-page />
    } @else {
      <sc-page-head [title]="title()" />
      <div class="container-sc pt-6 sm:pt-8">
        @if (data.error()) {
          <sc-error [message]="errorText()" (retry)="data.reload()" />
        } @else {
          @if (collection()?.banner_url; as banner) {
            <img
              [src]="banner"
              alt=""
              class="mb-8 aspect-[16/5] w-full rounded-xl border border-line object-cover"
            />
          }
          @if (data.hasValue() && !collection()?.products?.length) {
            <sc-empty [title]="'collection.empty' | t" ctaLink="/shop" />
          } @else {
            <h2 class="sr-only">{{ 'catalog.products' | t }}</h2>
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
    }
  `,
})
export class CollectionPage {
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nStore);
  readonly slug = input.required<string>();
  readonly page = input<string>();

  protected readonly pageSize = PAGE_SIZE;
  protected readonly currentPage = computed(() => Math.max(1, Number(this.page()) || 1));
  protected readonly data = rxResource({
    id: onceFromServer('collection'),
    params: () => ({ slug: this.slug(), page: this.currentPage() }),
    stream: ({ params }) => this.catalog.collection(params.slug, params.page),
  });
  protected readonly collection = computed(() =>
    this.data.hasValue() ? this.data.value().items : null,
  );
  protected readonly total = computed(() =>
    this.data.hasValue() ? this.data.value().meta.total : 0,
  );
  private readonly name = computed(() => {
    const collection = this.collection();
    return collection ? bothOf(collection.name, collection.name_bn) : messageOf('collection.title');
  });
  protected readonly title = computed(() => this.i18n.t(this.name()));
  protected readonly isMissing = computed(() => isNotFound(this.data.error()));
  protected readonly errorText = computed(() => errorMessage(this.data.error()));

  constructor() {
    const seo = inject(Seo);
    const ld = inject(StructuredData);
    effect(() => {
      const col = this.collection();
      const name = this.name();
      const description = col && collectionSeoDescription(col.name, col.name_bn);
      seo.set(name, description, col?.banner_url);
      const crumb = { name: name.en, path: `/collections/${this.slug()}` };
      ld.set('breadcrumb', breadcrumbJsonLd(ld.origin, [crumb]));
      const products = col?.products ?? [];
      ld.set(
        'itemlist',
        products.length
          ? itemListJsonLd(
              ld.origin,
              name.en,
              products.map((p) => ({ name: p.name_en, path: `/product/${p.slug}` })),
            )
          : null,
      );
    });
    inject(DestroyRef).onDestroy(() => {
      ld.set('breadcrumb', null);
      ld.set('itemlist', null);
    });
  }

  protected goToPage(n: number): void {
    void this.router.navigate([], {
      queryParams: { page: n > 1 ? n : null },
      queryParamsHandling: 'merge',
    });
  }
}
