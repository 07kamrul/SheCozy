import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { ProductCard } from '../core/api.types';
import { TakaPipe } from '../core/format';
import { StarsComponent } from './stars';

export const PLACEHOLDER_IMAGE = '/placeholder-product.svg';

@Component({
  selector: 'sc-product-card',
  imports: [RouterLink, TakaPipe, StarsComponent, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let p = product();
    <a
      [routerLink]="['/product', p.slug]"
      class="group flex h-full flex-col overflow-hidden rounded-lg border border-line bg-white transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div class="relative aspect-[3/4] overflow-hidden bg-brand-50">
        <img
          [ngSrc]="image()"
          [alt]="p.name_en"
          fill
          [priority]="priority()"
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
          class="object-cover transition duration-300 group-hover:scale-105"
        />
        @if (p.discount_percent > 0) {
          <span
            class="absolute left-2 top-2 rounded bg-brand-500 px-1.5 py-0.5 text-xs font-bold text-white"
          >
            -{{ p.discount_percent }}%
          </span>
        }
        @if (!p.in_stock) {
          <span
            class="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-xs font-semibold text-white"
          >
            Out of stock
          </span>
        }
      </div>
      <div class="flex flex-1 flex-col gap-1 p-2.5">
        <h3
          class="line-clamp-2 min-h-[2.5rem] text-sm font-medium text-ink group-hover:text-brand-600"
        >
          {{ p.name_en }}
        </h3>
        @if (p.review_count > 0) {
          <sc-stars [rating]="+p.avg_rating" [count]="p.review_count" />
        }
        <div class="mt-auto flex items-baseline gap-2">
          <span class="text-base font-bold text-brand-600">{{ p.price | taka }}</span>
          @if (p.compare_at_price && +p.compare_at_price > +p.price) {
            <span class="text-xs text-muted line-through">{{ p.compare_at_price | taka }}</span>
          }
        </div>
      </div>
    </a>
  `,
})
export class ProductCardComponent {
  readonly product = input.required<ProductCard>();
  readonly priority = input(false);
  protected readonly image = computed(() => this.product().image_url || PLACEHOLDER_IMAGE);
}
