import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap, tap } from 'rxjs';

import { ProductDetail } from '../../core/api.types';
import { CompareStore } from '../../core/compare.store';
import { TakaPipe } from '../../core/format';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { orderByIds } from '../../core/id-list';
import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { QuickAddStore } from '../../shared/quick-add.store';
import { PageHeadComponent } from '../../shared/page-head';
import { StarsComponent } from '../../shared/stars';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { attributeLabels } from './compare-rows';

@Component({
  selector: 'sc-compare-page',
  imports: [
    EmptyStateComponent,
    ErrorStateComponent,
    NgOptimizedImage,
    PageHeadComponent,
    RouterLink,
    StarsComponent,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sc-page-head [title]="'compare.title' | t" />
    <div class="container-sc pt-8 sm:pt-12">
      @if (compare.count() === 0) {
        <sc-empty icon="arrow-left-right" [title]="'compare.empty' | t" ctaLink="/shop" />
      } @else if (details.error()) {
        <sc-error [message]="'compare.failed' | t" (retry)="details.reload()" />
      } @else if (!details.hasValue()) {
        <div class="skeleton h-72"></div>
      } @else {
        <div class="mb-3 flex justify-end">
          <button
            type="button"
            class="btn rounded-[4px] border border-bs-pink bg-[#fff0f5] px-4 py-1.5 text-xs font-bold text-bs-pink hover:bg-bs-pink hover:text-white"
            (click)="compare.clear()"
          >
            {{ i18n.locale() === 'bn' ? 'তুলনা তালিকা মুছুন' : 'Reset Compare List' }}
          </button>
        </div>
        <div class="relative overflow-x-auto rounded-[4px] border border-[#f0f0f3] bg-white shadow-sm">
          <table class="w-full min-w-[40rem] border-collapse text-sm">
            <thead class="bg-[#fff0f5]">
              <tr>
                <td class="w-28 p-4 lg:w-44"></td>
                @for (p of products(); track p.id) {
                  <th scope="col" class="min-w-40 p-4 text-left align-top">
                    <a [routerLink]="['/product', p.slug]" class="block max-w-48">
                      <span
                        class="relative mb-3 block aspect-square overflow-hidden rounded-[4px] bg-white"
                      >
                        <img
                          [ngSrc]="p.images[0]?.url || placeholder"
                          alt=""
                          fill
                          sizes="25vw"
                          class="object-cover"
                        />
                      </span>
                      <span class="text-sm font-semibold text-ink hover:text-bs-pink">{{
                        i18n.pick(p.name_en, p.name_bn)
                      }}</span>
                    </a>
                    <button
                      type="button"
                      class="mt-1 min-h-8 text-xs font-bold text-muted underline underline-offset-4 hover:text-bs-pink"
                      (click)="compare.remove(p.id)"
                    >
                      {{ 'compare.remove' | t }}
                    </button>
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              <tr class="border-t border-line">
                <th scope="row" [class]="rowName">{{ 'compare.price' | t }}</th>
                @for (p of products(); track p.id) {
                  <td class="p-4 align-top font-bold text-brand-500">
                    {{ p.price_min | taka }}
                    @if (p.price_min !== p.price_max) {
                      – {{ p.price_max | taka }}
                    }
                  </td>
                }
              </tr>
              @for (row of rows(); track row.label) {
                <tr class="border-t border-line">
                  <th scope="row" [class]="rowName">{{ row.label }}</th>
                  @for (cell of row.cells; track $index) {
                    <td class="p-4 align-top">{{ cell }}</td>
                  }
                </tr>
              }
              <tr class="border-t border-line">
                <th scope="row" [class]="rowName">{{ 'compare.rating' | t }}</th>
                @for (p of products(); track p.id) {
                  <td class="p-4 align-top">
                    @if (p.review_count > 0) {
                      <sc-stars [rating]="+p.avg_rating" [count]="p.review_count" />
                    } @else {
                      –
                    }
                  </td>
                }
              </tr>
              <tr class="border-t border-line">
                <td class="p-4"></td>
                @for (p of products(); track p.id) {
                  <td class="p-4 align-top">
                    @if (p.in_stock) {
                      <button
                        type="button"
                        class="btn-primary px-5"
                        [attr.aria-label]="
                          'card.add' | t: { name: i18n.pick(p.name_en, p.name_bn) }
                        "
                        (click)="quickAdd.start(p)"
                      >
                        {{ 'card.quickAdd' | t }}
                      </button>
                    } @else {
                      <span class="font-bold text-muted">{{ 'product.outOfStock' | t }}</span>
                    }
                  </td>
                }
              </tr>
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class ComparePage {
  private readonly catalog = inject(CatalogService);
  protected readonly compare = inject(CompareStore);
  protected readonly quickAdd = inject(QuickAddStore);
  protected readonly rowName = 'p-4 text-left align-top font-bold text-plum';
  protected readonly i18n = inject(I18nStore);
  protected readonly placeholder = PLACEHOLDER_IMAGE;

  /** Cards by `ids` first, then each product's detail (sizes/colours/brand live there). */
  protected readonly details = rxResource({
    params: () => (this.compare.ids().length ? this.compare.ids() : undefined),
    stream: ({ params }) =>
      this.catalog.products({ ids: params, limit: params.length }).pipe(
        map((page) => page.items),
        tap((cards) => this.compare.keepOnly(cards.map((card) => card.id))),
        switchMap((cards) =>
          cards.length
            ? forkJoin(
                cards.map((card) =>
                  this.catalog.product(card.slug).pipe(catchError(() => of(null))),
                ),
              )
            : of([]),
        ),
        map((list) => list.filter((p): p is ProductDetail => p !== null)),
      ),
  });

  protected readonly products = computed(() =>
    this.details.hasValue() ? orderByIds(this.details.value(), this.compare.ids()) : [],
  );
  protected readonly rows = computed(() => [
    {
      label: this.i18n.t('compare.brand'),
      cells: this.products().map((p) => p.brand?.name ?? '–'),
    },
    {
      label: this.i18n.t('compare.sizes'),
      cells: this.labels('size'),
    },
    {
      label: this.i18n.t('compare.colors'),
      cells: this.labels('color'),
    },
  ]);

  constructor() {
    inject(Seo).set(messageOf('compare.title'));
  }

  private labels(code: string): string[] {
    return this.products().map((p) =>
      attributeLabels(p, code, (en, bn) => this.i18n.pick(en, bn)),
    );
  }
}
