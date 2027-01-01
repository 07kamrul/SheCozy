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

/**
 * The colours follow `aria-pressed`. Classes picked by the state would be added to the ones the server wrote for a
 * card that nobody has saved, and the old colour would win.
 */
const HOV_BTN =
  'relative z-10 flex size-8 items-center justify-center rounded-full bg-white text-[#222222] shadow-sm transition ' +
  'hover:bg-bs-pink hover:text-white aria-pressed:bg-bs-pink aria-pressed:text-white';

/**
 * brashopbd.com `.aiz-card-box` product card: 1:1 square image, top-left OFF badge,
 * top-right hover action stack (wishlist, compare, quick-add modal), price above 2-line title.
 */
@Component({
  selector: 'sc-product-card',
  imports: [IconComponent, NgOptimizedImage, RouterLink, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    @let p = product();
    <article
      class="group relative flex h-full flex-col overflow-hidden rounded-[4px] border border-[#f0f0f3] bg-white transition hover:shadow-md"
    >
      <div class="relative aspect-square overflow-hidden bg-[#f8f9fa]">
        <img
          [ngSrc]="image()"
          [alt]="name()"
          fill
          [priority]="priority()"
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 15rem"
          class="object-cover transition duration-500 ease-out group-hover:scale-[1.03]"
          [class.opacity-60]="!p.in_stock"
        />
        @if (p.discount_percent > 0) {
          <span
            class="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-[3px] bg-white/95 px-1.5 py-0.5 text-[10px] font-bold text-[#222222] shadow-xs"
          >
            OFF
            <span class="rounded-[2px] bg-bs-pink px-1 py-px text-white"
              >{{ p.discount_percent }}%</span
            >
          </span>
        }
        @if (!p.in_stock) {
          <span
            class="absolute bottom-2 left-2 rounded-[3px] bg-white/95 px-2 py-0.5 text-[11px] font-bold text-[#222222] shadow-xs"
            >{{ 'product.outOfStock' | t }}</span
          >
        }

        <!-- Top-right hover action stack (.aiz-p-hov-icon) -->
        <div
          class="absolute right-2 top-2 flex flex-col gap-1.5 transition duration-200 lg:translate-x-2 lg:opacity-0 lg:group-focus-within:translate-x-0 lg:group-focus-within:opacity-100 lg:group-hover:translate-x-0 lg:group-hover:opacity-100"
        >
          <button
            type="button"
            [class]="hovBtn"
            [title]="(saved() ? 'card.unsave' : 'card.save') | t: { name: name() }"
            [attr.aria-label]="(saved() ? 'card.unsave' : 'card.save') | t: { name: name() }"
            [attr.aria-pressed]="saved()"
            (click)="toggleWishlist()"
          >
            <sc-icon name="heart" [filled]="saved()" class="size-4" />
          </button>
          @if (quickActions() && compareEnabled()) {
            <button
              type="button"
              [class]="hovBtn"
              [title]="(compared() ? 'card.uncompare' : 'card.compare') | t: { name: name() }"
              [attr.aria-label]="
                (compared() ? 'card.uncompare' : 'card.compare') | t: { name: name() }
              "
              [attr.aria-pressed]="compared()"
              (click)="compare.toggle(p.id)"
            >
              <sc-icon name="arrow-left-right" class="size-4" />
            </button>
          }
          @if (quickActions() && p.in_stock) {
            <button
              type="button"
              [class]="hovBtn"
              [title]="'card.add' | t: { name: name() }"
              [attr.aria-label]="'card.add' | t: { name: name() }"
              [attr.aria-disabled]="adding() || null"
              (click)="quickAdd.start(p)"
            >
              @if (adding()) {
                <span
                  class="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
                  aria-hidden="true"
                ></span>
              } @else {
                <sc-icon name="shopping-bag" class="size-4" />
              }
            </button>
          }
        </div>
      </div>

      <div class="flex flex-1 flex-col p-2 text-left md:p-3">
        <p class="flex flex-wrap items-baseline gap-x-1.5 text-[15px] tabular-nums">
          @if (p.compare_at_price && +p.compare_at_price > +p.price) {
            <del class="text-[13px] font-semibold text-[#888888]">{{
              p.compare_at_price | taka
            }}</del>
          }
          <span class="font-bold text-bs-pink">{{ p.price | taka }}</span>
        </p>
        <h3 class="mt-1 line-clamp-2 min-h-[35px] text-[13px] font-semibold leading-[1.4] text-ink">
          <a
            [routerLink]="['/product', p.slug]"
            class="transition-colors after:absolute after:inset-0 group-hover:text-bs-pink"
            >{{ name() }}</a
          >
        </h3>
      </div>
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

  protected readonly hovBtn = HOV_BTN;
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
