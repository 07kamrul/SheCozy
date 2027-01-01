import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { CartStore } from '../../core/cart.store';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { QtyStepperComponent } from '../../shared/qty-stepper';
import { EmptyStateComponent } from '../../shared/state-views';

/** Centered 6-column cart table matching brashopbd.com (/cart); coupons & shipping are on Checkout. */
@Component({
  selector: 'sc-cart-page',
  imports: [
    EmptyStateComponent,
    IconComponent,
    NgOptimizedImage,
    QtyStepperComponent,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-6 lg:py-8">
      @let c = cart.cart();
      @if (!c || c.items.length === 0) {
        <div class="mx-auto max-w-4xl rounded-[4px] border border-[#f0f0f3] bg-white p-8 shadow-sm">
          <sc-empty
            [title]="'cart.empty' | t"
            [text]="'cart.emptyText' | t"
            ctaLink="/shop"
            [ctaLabel]="'cart.start' | t"
          />
        </div>
      } @else {
        <div
          class="mx-auto max-w-5xl rounded-[4px] border border-[#f0f0f3] bg-white p-4 shadow-sm sm:p-6"
        >
          <!-- 6-Column Header on Desktop -->
          <div
            class="hidden grid-cols-[minmax(0,2.5fr)_1fr_0.7fr_1.1fr_1fr_auto] items-center gap-4 border-b border-[#eeeeee] pb-3 text-xs font-semibold uppercase tracking-wide text-[#666666] lg:grid"
          >
            <span>{{ i18n.locale() === 'bn' ? 'পণ্য' : 'Product' }}</span>
            <span>{{ i18n.locale() === 'bn' ? 'দাম' : 'Price' }}</span>
            <span>{{ i18n.locale() === 'bn' ? 'ট্যাক্স' : 'Tax' }}</span>
            <span>{{ i18n.locale() === 'bn' ? 'পরিমাণ' : 'Quantity' }}</span>
            <span>{{ i18n.locale() === 'bn' ? 'মোট' : 'Total' }}</span>
            <span class="text-right">{{ i18n.locale() === 'bn' ? 'মুছুন' : 'Remove' }}</span>
          </div>

          <ul class="divide-y divide-[#eeeeee]">
            @for (line of c.items; track line.id) {
              <li
                class="grid items-center gap-4 py-4 lg:grid-cols-[minmax(0,2.5fr)_1fr_0.7fr_1.1fr_1fr_auto]"
              >
                <div class="flex items-center gap-3">
                  <a
                    [routerLink]="['/product', line.product_slug]"
                    class="relative size-16 shrink-0 overflow-hidden rounded-[4px] border border-[#f0f1f6] bg-[#f8f9fa]"
                  >
                    <img
                      [ngSrc]="line.image_url || placeholder"
                      [alt]="line.product_name"
                      fill
                      sizes="64px"
                      class="object-cover"
                    />
                  </a>
                  <div class="min-w-0">
                    <a
                      [routerLink]="['/product', line.product_slug]"
                      class="line-clamp-2 text-sm font-semibold text-ink hover:text-bs-pink"
                      >{{ line.product_name }}</a
                    >
                    @if (line.variant_label) {
                      <p class="mt-0.5 text-xs text-muted">{{ line.variant_label }}</p>
                    }
                    @if (line.warning) {
                      <p class="mt-0.5 text-xs font-semibold text-warning">{{ line.warning }}</p>
                    }
                  </div>
                </div>

                <div class="flex items-center justify-between text-sm lg:block">
                  <span class="text-xs text-muted lg:hidden">Price</span>
                  <span class="font-semibold tabular-nums">{{ line.unit_price | taka }}</span>
                </div>

                <div class="flex items-center justify-between text-sm lg:block">
                  <span class="text-xs text-muted lg:hidden">Tax</span>
                  <span class="text-muted tabular-nums">{{ 0 | taka }}</span>
                </div>

                <div class="flex items-center justify-between lg:block">
                  <span class="text-xs text-muted lg:hidden">Quantity</span>
                  <sc-qty-stepper
                    [qty]="line.qty"
                    [max]="line.available"
                    [disabled]="cart.busy()"
                    (qtyChange)="cart.setQty(line.id, $event)"
                  />
                </div>

                <div class="flex items-center justify-between text-sm lg:block">
                  <span class="text-xs text-muted lg:hidden">Total</span>
                  <span class="font-bold text-bs-pink tabular-nums">{{
                    line.line_total | taka
                  }}</span>
                </div>

                <div class="flex justify-end">
                  <button
                    type="button"
                    class="flex size-8 items-center justify-center rounded-full bg-[#fff0f5] text-bs-pink transition hover:bg-bs-pink hover:text-white"
                    [disabled]="cart.busy()"
                    [attr.aria-label]="'cart.remove' | t: { name: line.product_name }"
                    (click)="cart.remove(line.id)"
                  >
                    <sc-icon name="trash" class="size-4" />
                  </button>
                </div>
              </li>
            }
          </ul>

          <div
            class="mt-4 flex items-center justify-between border-t border-[#eeeeee] pt-4 text-base"
          >
            <span class="font-semibold text-[#555555]">{{ 'cart.subtotal' | t }}</span>
            <span class="text-lg font-bold text-ink tabular-nums">{{ c.subtotal | taka }}</span>
          </div>

          <div class="mt-6 flex flex-wrap items-center justify-between gap-3">
            <a
              routerLink="/"
              class="inline-flex items-center gap-1.5 text-sm font-semibold text-bs-pink hover:underline"
            >
              <sc-icon name="arrow-left" class="size-4" />
              <span>{{ i18n.locale() === 'bn' ? 'শপে ফিরে যান' : 'Return to shop' }}</span>
            </a>
            <a
              routerLink="/checkout"
              class="btn rounded-[4px] bg-bs-pink px-7 text-sm font-bold text-white hover:bg-bs-hover"
            >
              {{ 'cart.toCheckout' | t }}
            </a>
          </div>
        </div>
      }
    </div>
  `,
})
export class CartPage {
  protected readonly cart = inject(CartStore);
  protected readonly i18n = inject(I18nStore);
  protected readonly placeholder = PLACEHOLDER_IMAGE;

  constructor() {
    inject(Seo).set('Shopping cart');
  }
}
