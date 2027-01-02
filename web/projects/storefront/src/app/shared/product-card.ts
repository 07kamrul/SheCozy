import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { ProductCard } from '../core/api.types';
import { PLACEHOLDER_IMAGE } from '../core/brand';
import { CompareStore } from '../core/compare.store';
import { NumPipe, TakaPipe } from '../core/format';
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
  'relative z-10 flex size-9 pointer-coarse:size-11 items-center justify-center rounded-full border border-line/40 bg-white/92 text-plum shadow-sm backdrop-blur-xs transition duration-200 ' +
  'hover:border-brand-500 hover:bg-brand-500 hover:text-white aria-pressed:border-brand-500 aria-pressed:bg-brand-500 aria-pressed:text-white';

/**
 * Editorial product card without a box around it: the photo carries it. 4:5 portrait framing, frosted
 * discount pill, circular floating action buttons, desktop hover Quick Add pill, and tabular BDT price.
 */
@Component({
  selector: 'sc-product-card',
  imports: [IconComponent, NgOptimizedImage, NumPipe, RouterLink, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    @let p = product();
    <article class="group relative flex h-full flex-col">
      <div
        class="relative aspect-[4/5] overflow-hidden rounded-2xl bg-brand-50 ring-1 ring-line/40 transition duration-300 group-hover:shadow-lg"
      >
        <img
          [ngSrc]="image()"
          [alt]="name()"
          fill
          [priority]="priority()"
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 18rem"
          class="object-cover transition duration-500 ease-out group-hover:scale-[1.04]"
          [class.opacity-60]="!p.in_stock"
        />
        @if (p.discount_percent > 0) {
          <span
            class="absolute left-2.5 top-2.5 inline-flex items-center rounded-full bg-brand-500 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white shadow-sm tabular-nums"
          >
            -{{ p.discount_percent | num }}%
          </span>
        }
        @if (!p.in_stock) {
          <span
            class="absolute bottom-2.5 left-2.5 rounded-full bg-plum/85 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs"
            >{{ 'product.outOfStock' | t }}</span
          >
        }

        <!-- Top-right floating action stack -->
        <div
          class="absolute right-2.5 top-2.5 flex flex-col gap-1.5 transition duration-200 lg:translate-x-1.5 lg:opacity-0 lg:group-focus-within:translate-x-0 lg:group-focus-within:opacity-100 lg:group-hover:translate-x-0 lg:group-hover:opacity-100"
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
              [class]="hovBtn + ' max-lg:hidden'"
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

      <div class="flex flex-1 flex-col px-0.5 pt-3 text-left">
        <h3
          class="line-clamp-2 min-h-[2.5rem] text-[13.5px] font-semibold leading-[1.45] text-plum"
        >
          <a
            [routerLink]="['/product', p.slug]"
            class="transition-colors after:absolute after:inset-0 group-hover:text-brand-500"
            >{{ name() }}</a
          >
        </h3>
        <div class="mt-auto flex flex-wrap items-baseline justify-between gap-2 pt-2">
          <p class="flex flex-wrap items-baseline gap-x-1.5 text-[15px] tabular-nums">
            <span class="font-bold text-brand-500">{{ p.price | taka }}</span>
            @if (p.compare_at_price && +p.compare_at_price > +p.price) {
              <del class="text-[12.5px] font-medium text-gray-400">{{
                p.compare_at_price | taka
              }}</del>
            }
          </p>
          @if (p.review_count > 0) {
            <span
              class="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-muted tabular-nums"
            >
              <sc-icon name="star" [filled]="true" class="size-3.5 text-champagne" />
              {{ (+p.avg_rating).toFixed(1) | num }}
            </span>
          }
        </div>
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
  /** Compare and cart buttons. The heart is always there; compare needs the room of a wider screen. */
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
