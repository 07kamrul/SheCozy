import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { ProductCard } from '../core/api.types';
import { TakaPipe } from '../core/format';
import { WishlistStore } from '../core/wishlist.store';
import { QuickAddStore } from './quick-add.store';
import { StarsComponent } from './stars';

export const PLACEHOLDER_IMAGE = '/placeholder-product.svg';

/**
 * Quick-action buttons sit beside (not inside) the card link: nested interactive content is
 * invalid HTML. They fade in on hover for mouse users and are always visible on touch.
 */
const QUICK_ACTION =
  'pointer-events-auto absolute right-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow transition hover:text-brand-600 focus-visible:opacity-100 group-focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100';

@Component({
  selector: 'sc-product-card',
  imports: [RouterLink, TakaPipe, StarsComponent, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let p = product();
    <div class="group relative h-full transition hover:-translate-y-0.5">
      <a
        [routerLink]="['/product', p.slug]"
        class="flex h-full flex-col overflow-hidden rounded-lg border border-line bg-white transition hover:shadow-md"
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

      @if (quickActions()) {
        <!-- Overlay matching the 3:4 image area; only the buttons receive clicks. -->
        <div class="pointer-events-none absolute inset-x-px top-px aspect-[3/4]">
          <button
            type="button"
            [class]="
              quickAction +
              ' top-2' +
              (saved() ? ' text-brand-600 [@media(hover:hover)]:opacity-100' : ' text-ink')
            "
            [attr.aria-label]="
              (saved() ? 'Remove ' : 'Save ') +
              p.name_en +
              (saved() ? ' from wishlist' : ' to wishlist')
            "
            [attr.aria-pressed]="saved()"
            (click)="toggleWishlist()"
          >
            <svg
              class="h-5 w-5"
              viewBox="0 0 24 24"
              [attr.fill]="saved() ? 'currentColor' : 'none'"
              stroke="currentColor"
              stroke-width="1.8"
              aria-hidden="true"
            >
              <path
                d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6C19 16.5 12 21 12 21z"
              />
            </svg>
          </button>
          @if (p.in_stock) {
            <button
              type="button"
              [class]="quickAction + ' bottom-2'"
              [attr.aria-label]="'Add ' + p.name_en + ' to cart'"
              [disabled]="adding()"
              (click)="quickAdd.start(p)"
            >
              @if (adding()) {
                <span
                  class="h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent"
                  aria-hidden="true"
                ></span>
              } @else {
                <svg
                  class="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  aria-hidden="true"
                >
                  <path d="M6 7h12l-1 13H7L6 7z" />
                  <path d="M9 7a3 3 0 0 1 6 0" />
                  <path d="M12 11v5M9.5 13.5h5" />
                </svg>
              }
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class ProductCardComponent {
  readonly product = input.required<ProductCard>();
  readonly priority = input(false);
  /** Wishlist heart + add-to-cart overlay. */
  readonly quickActions = input(true);

  protected readonly wishlist = inject(WishlistStore);
  protected readonly quickAdd = inject(QuickAddStore);
  protected readonly quickAction = QUICK_ACTION;

  protected readonly image = computed(() => this.product().image_url || PLACEHOLDER_IMAGE);
  protected readonly saved = computed(() => this.wishlist.ids().has(this.product().id));
  protected readonly adding = computed(() => this.quickAdd.loadingId() === this.product().id);

  protected toggleWishlist(): void {
    void this.wishlist.toggle(this.product().id);
  }
}
