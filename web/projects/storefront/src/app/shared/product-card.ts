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

/**
 * The colours follow `aria-pressed`. Classes picked by the state would be added to the ones the server wrote for a
 * card that nobody has saved, and the old colour would win.
 */
const ROUND =
  'z-10 flex size-11 shrink-0 items-center justify-center rounded-full border text-plum transition ' +
  'hover:text-brand-500 active:scale-95 aria-pressed:border-brand-500 aria-pressed:text-brand-500';

/**
 * Photo, name and price in a box, with the buttons below. The name is the only link and stretches over the whole
 * card, so the buttons lie beside it instead of inside. They are visible at all times.
 */
@Component({
  selector: 'sc-product-card',
  imports: [IconComponent, NgOptimizedImage, RouterLink, StarsComponent, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    @let p = product();
    <article class="card group relative flex h-full flex-col p-2 transition hover:shadow-md">
      <div class="relative aspect-[3/4] overflow-hidden rounded-md bg-brand-50">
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
          <span class="badge absolute left-2 top-2 bg-brand-500 text-white"
            >-{{ p.discount_percent }}%</span
          >
        }
        @if (!p.in_stock) {
          <span class="badge absolute bottom-2 left-2 bg-white text-ink">{{
            'product.outOfStock' | t
          }}</span>
        }
      </div>

      <div class="flex flex-1 flex-col px-1 pt-2.5">
        <h3 class="line-clamp-2 text-sm font-bold leading-5 sm:text-base sm:leading-6">
          <a
            [routerLink]="['/product', p.slug]"
            class="transition-colors after:absolute after:inset-0 after:rounded-lg group-hover:text-brand-600"
            >{{ name() }}</a
          >
        </h3>
        @if (p.review_count > 0) {
          <sc-stars class="mt-1" [rating]="+p.avg_rating" [count]="p.review_count" />
        }
        <p class="mt-auto flex flex-wrap items-baseline gap-x-2 pt-1.5 text-sm tabular-nums">
          <span class="font-bold text-brand-500">{{ p.price | taka }}</span>
          @if (p.compare_at_price && +p.compare_at_price > +p.price) {
            <s class="text-muted">{{ p.compare_at_price | taka }}</s>
          }
        </p>
        <div class="flex items-center gap-1.5 pt-2 pb-1">
          @if (quickActions() && p.in_stock) {
            <button
              type="button"
              class="btn-primary relative z-10 min-w-0 flex-1 px-2"
              [attr.aria-label]="'card.add' | t: { name: name() }"
              [attr.aria-disabled]="adding() || null"
              (click)="quickAdd.start(p)"
            >
              @if (adding()) {
                <span
                  class="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                  aria-hidden="true"
                ></span>
              } @else {
                {{ 'card.quickAdd' | t }}
              }
            </button>
          }
          <button
            type="button"
            [class]="round + ' relative ml-auto border-line bg-white hover:border-brand-500'"
            [attr.aria-label]="(saved() ? 'card.unsave' : 'card.save') | t: { name: name() }"
            [attr.aria-pressed]="saved()"
            (click)="toggleWishlist()"
          >
            <sc-icon name="heart" [filled]="saved()" />
          </button>
        </div>
      </div>

      @if (quickActions() && compareEnabled()) {
        <button
          type="button"
          [class]="
            round +
            ' absolute right-3.5 top-3.5 border-transparent bg-white shadow-sm' +
            ' aria-pressed:bg-brand-100 aria-pressed:shadow-none'
          "
          [attr.aria-label]="(compared() ? 'card.uncompare' : 'card.compare') | t: { name: name() }"
          [attr.aria-pressed]="compared()"
          (click)="compare.toggle(p.id)"
        >
          <sc-icon name="arrow-left-right" class="size-[18px]" />
        </button>
      }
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
