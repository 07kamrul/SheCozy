import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { ProductDetail } from '../../core/api.types';
import { CompareStore } from '../../core/compare.store';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { orderByIds } from '../../core/id-list';
import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { PLACEHOLDER_IMAGE } from '../../shared/product-card';
import { StarsComponent } from '../../shared/stars';
import { ErrorStateComponent } from '../../shared/state-views';
import { attributeLabels } from './compare-rows';

@Component({
  selector: 'sc-compare-page',
  imports: [RouterLink, NgOptimizedImage, TakaPipe, StarsComponent, ErrorStateComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-6">
      <h1 class="section-title">{{ 'compare.title' | t }}</h1>
      @if (compare.count() === 0) {
        <p class="rounded-lg bg-brand-50 p-6 text-center text-sm">
          {{ 'compare.empty' | t }}
          <a routerLink="/shop" class="ml-1 font-semibold text-brand-600 underline">{{ 'cart.continue' | t }}</a>
        </p>
      } @else if (details.error()) {
        <sc-error message="Could not load the products." (retry)="details.reload()" />
      } @else if (!details.hasValue()) {
        <div class="skeleton h-72"></div>
      } @else {
        <div class="overflow-x-auto">
          <table class="w-full min-w-[40rem] border-collapse text-sm">
            <tbody>
              <tr>
                <th scope="row" class="w-28 p-2 text-left align-top"></th>
                @for (p of products(); track p.id) {
                  <td class="w-1/4 min-w-40 p-2 align-top">
                    <a [routerLink]="['/product', p.slug]" class="block">
                      <span class="relative mb-2 block aspect-[3/4] overflow-hidden rounded bg-brand-50">
                        <img [ngSrc]="p.images[0]?.url || placeholder" [alt]="p.name_en" fill sizes="25vw" class="object-cover" />
                      </span>
                      <span class="font-semibold hover:text-brand-600">{{ i18n.pick(p.name_en, p.name_bn) }}</span>
                    </a>
                    <button type="button" class="mt-1 text-xs font-semibold text-muted underline hover:text-brand-600" (click)="compare.remove(p.id)">
                      {{ 'compare.remove' | t }}
                    </button>
                  </td>
                }
              </tr>
              @for (row of rows(); track row.label) {
                <tr class="border-t border-line">
                  <th scope="row" class="p-2 text-left align-top font-semibold">{{ row.label }}</th>
                  @for (cell of row.cells; track $index) {
                    <td class="p-2 align-top">{{ cell }}</td>
                  }
                </tr>
              }
              <tr class="border-t border-line">
                <th scope="row" class="p-2 text-left align-top font-semibold">Price</th>
                @for (p of products(); track p.id) {
                  <td class="p-2 align-top font-bold text-brand-600">
                    {{ p.price_min | taka }}@if (p.price_min !== p.price_max) { – {{ p.price_max | taka }} }
                  </td>
                }
              </tr>
              <tr class="border-t border-line">
                <th scope="row" class="p-2 text-left align-top font-semibold">Rating</th>
                @for (p of products(); track p.id) {
                  <td class="p-2 align-top">
                    @if (p.review_count > 0) { <sc-stars [rating]="+p.avg_rating" [count]="p.review_count" /> } @else { – }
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
  protected readonly i18n = inject(I18nStore);
  protected readonly placeholder = PLACEHOLDER_IMAGE;

  /** Cards by `ids` first, then each product's detail (sizes/colours/brand live there). */
  protected readonly details = rxResource({
    params: () => (this.compare.ids().length ? this.compare.ids() : undefined),
    stream: ({ params }) =>
      this.catalog.products({ ids: params, limit: params.length }).pipe(
        switchMap((page) =>
          forkJoin(
            page.items.map((card) =>
              this.catalog.product(card.slug).pipe(catchError(() => of(null))),
            ),
          ),
        ),
        map((list) => list.filter((p): p is ProductDetail => p !== null)),
      ),
  });

  protected readonly products = computed(() =>
    this.details.hasValue() ? orderByIds(this.details.value(), this.compare.ids()) : [],
  );
  protected readonly rows = computed(() => [
    { label: 'Brand', cells: this.products().map((p) => p.brand?.name ?? '–') },
    { label: 'Sizes', cells: this.products().map((p) => attributeLabels(p, 'size')) },
    { label: 'Colours', cells: this.products().map((p) => attributeLabels(p, 'color')) },
  ]);

  constructor() {
    inject(Seo).set('Compare products');
  }
}
