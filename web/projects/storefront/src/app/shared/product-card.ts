import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { ProductCard } from '../core/api.types';
import { PLACEHOLDER_IMAGE } from '../core/brand';
import { CompareStore } from '../core/compare.store';
import { TakaPipe } from '../core/format';
import { I18nStore } from '../core/i18n.store';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { WishlistStore } from '../core/wishlist.store';
import { IconComponent } from './icon';
import { QuickAddStore } from './quick-add.store';
import { StarsComponent } from './stars';

const ROUND =
  'relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full transition';

/**
 * Photo with name and price below it. The name is the only link and stretches over the whole card, so the
 * buttons lie beside it instead of inside. The heart, compare and cart buttons are visible at all times.
 */
@Component({
  selector: 'sc-product-card',
  imports: [IconComponent, NgOptimizedImage, RouterLink, StarsComponent, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    @let p = product();
    <article class="group relative flex h-full flex-col">
      <div class="relative aspect-[3/4] overflow-hidden rounded-xl bg-brand-50">
        <img
          [ngSrc]="image()"
          [alt]="name()"
          fill
          [priority]="priority()"
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 18rem"
          class="object-cover transition duration-700 ease-out group-hover:scale-[1.04]"
          [class.opacity-60]="!p.in_stock"
        />
        @if (p.discount_percent > 0) {
          <span
            class="absolute left-2.5 top-2.5 rounded-full bg-brand-500 px-2.5 py-1 text-xs font-semibold text-white"
            >-{{ p.discount_percent }}%</span
          >
        }
        @if (!p.in_stock) {
          <span
            class="absolute bottom-2.5 left-2.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink"
            >{{ 'product.outOfStock' | t }}</span
          >
        }
      </div>

      <div class="flex flex-1 flex-col px-0.5 pt-3">
        <h3 class="line-clamp-2 text-[15px] font-medium leading-snug">
          <a
            [routerLink]="['/product', p.slug]"
            class="transition-colors after:absolute after:inset-0 after:rounded-xl group-hover:text-brand-600"
            >{{ name() }}</a
          >
        </h3>
        @if (p.review_count > 0) {
          <sc-stars class="mt-1" [rating]="+p.avg_rating" [count]="p.review_count" />
        }
        <div class="mt-auto flex items-end justify-between gap-1 pt-1.5">
          <p class="flex min-h-10 flex-wrap items-center gap-x-2">
            <span class="font-semibold text-brand-600">{{ p.price | taka }}</span>
            @if (p.compare_at_price && +p.compare_at_price > +p.price) {
              <s class="text-xs text-muted">{{ p.compare_at_price | taka }}</s>
            }
          </p>
          @if (quickActions()) {
            <div class="-mr-1 flex">
              @if (compareEnabled()) {
                <button
                  type="button"
                  [class]="
                    round +
                    (compared() ? ' bg-brand-100 text-brand-600' : ' text-muted hover:bg-brand-50')
                  "
                  [attr.aria-label]="
                    (compared() ? 'card.uncompare' : 'card.compare') | t: { name: name() }
                  "
                  [attr.aria-pressed]="compared()"
                  (click)="compare.toggle(p.id)"
                >
                  <sc-icon name="arrow-left-right" class="size-[18px]" />
                </button>
              }
              @if (p.in_stock) {
                <button
                  type="button"
                  [class]="round + ' text-brand-500 hover:bg-brand-500 hover:text-white'"
                  [attr.aria-label]="'card.add' | t: { name: name() }"
                  [disabled]="adding()"
                  (click)="quickAdd.start(p)"
                >
                  @if (adding()) {
                    <span
                      class="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                      aria-hidden="true"
                    ></span>
                  } @else {
                    <sc-icon name="shopping-bag" />
                  }
                </button>
              }
            </div>
          }
        </div>
      </div>

      <button
        type="button"
        class="absolute right-2 top-2 z-10 flex size-10 items-center justify-center rounded-full bg-white/90 shadow-sm transition hover:bg-white hover:text-brand-500 active:scale-90"
        [class.text-brand-400]="saved()"
        [attr.aria-label]="(saved() ? 'card.unsave' : 'card.save') | t: { name: name() }"
        [attr.aria-pressed]="saved()"
        (click)="toggleWishlist()"
      >
        <sc-icon name="heart" [filled]="saved()" />
      </button>
    </article>
  `,
})
export class ProductCardComponent {
  private readonly i18n = inject(I18nStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly wishlist = inject(WishlistStore);
  protected readonly compare = inject(CompareStore);
  protected readonly quickAdd = inject(QuickAddStore);

  readonly product = input.required<ProductCard>();
  readonly priority = input(false);
  /** Compare and cart buttons. The heart is always there. */
  readonly quickActions = input(true);

  protected readonly round = ROUND;
  protected readonly compareEnabled = computed(() => this.settings().features.compare);
  protected readonly compared = computed(() => this.compare.ids().includes(this.product().id));
  protected readonly name = computed(() =>
    this.i18n.pick(this.product().name_en, this.product().name_bn),
  );
  protected readonly image = computed(() => this.product().image_url || PLACEHOLDER_IMAGE);
  protected readonly saved = computed(() => this.wishlist.ids().has(this.product().id));
  protected readonly adding = computed(() => this.quickAdd.loadingId() === this.product().id);

  protected toggleWishlist(): void {
    void this.wishlist.toggle(this.product().id);
  }
}
