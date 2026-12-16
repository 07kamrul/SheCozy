import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TPipe } from '../../core/t.pipe';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { CartStore } from '../../core/cart.store';
import { TakaPipe } from '../../core/format';
import { Seo } from '../../core/seo';
import { PLACEHOLDER_IMAGE } from '../../shared/product-card';
import { EmptyStateComponent } from '../../shared/state-views';

export const FREE_SHIPPING_THRESHOLD = 3000;
const MAX_LINE_QTY = 10;

@Component({
  selector: 'sc-cart-page',
  imports: [RouterLink, NgOptimizedImage, TakaPipe, EmptyStateComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-6">
      <h1 class="section-title">{{ 'cart.title' | t }}</h1>
      @let c = cart.cart();
      @if (!c || c.items.length === 0) {
        <sc-empty
          title="Your cart is empty"
          text="Browse our latest bras, panties and nightwear."
          ctaLink="/shop"
        />
      } @else {
        <div class="grid gap-6 lg:grid-cols-[1fr_360px]">
          <ul class="divide-y divide-line rounded-lg border border-line bg-white">
            @for (line of c.items; track line.id) {
              <li class="flex gap-4 p-4">
                <a
                  [routerLink]="['/product', line.product_slug]"
                  class="relative h-28 w-20 shrink-0 overflow-hidden rounded bg-brand-50"
                >
                  <img
                    [ngSrc]="line.image_url || placeholder"
                    [alt]="line.product_name"
                    fill
                    sizes="80px"
                    class="object-cover"
                  />
                </a>
                <div class="min-w-0 flex-1">
                  <a
                    [routerLink]="['/product', line.product_slug]"
                    class="line-clamp-2 font-semibold hover:text-brand-600"
                    >{{ line.product_name }}</a
                  >
                  <p class="text-sm text-muted">{{ line.variant_label }}</p>
                  <p class="mt-1 font-bold text-brand-600">
                    {{ line.unit_price | taka }}
                    @if (line.compare_at_price && +line.compare_at_price > +line.unit_price) {
                      <span class="ml-1 text-sm font-normal text-muted line-through">{{
                        line.compare_at_price | taka
                      }}</span>
                    }
                  </p>
                  @if (line.warning) {
                    <p class="mt-1 text-xs font-semibold text-amber-600">{{ line.warning }}</p>
                  }
                  <div class="mt-2 flex items-center gap-4">
                    <div class="flex items-center rounded-md border border-line">
                      <button
                        class="px-3 py-1 disabled:opacity-40"
                        [disabled]="cart.busy() || line.qty <= 1"
                        (click)="cart.setQty(line.id, line.qty - 1)"
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <span class="min-w-8 text-center text-sm font-semibold">{{ line.qty }}</span>
                      <button
                        class="px-3 py-1 disabled:opacity-40"
                        [disabled]="cart.busy() || line.qty >= maxQty(line.available)"
                        (click)="cart.setQty(line.id, line.qty + 1)"
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>
                    <button
                      class="text-sm text-muted hover:text-red-600"
                      [disabled]="cart.busy()"
                      (click)="cart.remove(line.id)"
                    >
                      Remove
                    </button>
                  </div>
                </div>
                <p class="shrink-0 font-bold">{{ line.line_total | taka }}</p>
              </li>
            }
          </ul>

          <aside class="card h-fit space-y-4 p-5 lg:sticky lg:top-28">
            <h2 class="text-lg font-bold">{{ 'checkout.summary' | t }}</h2>
            @if (c.coupon_code) {
              <div class="flex items-center justify-between rounded bg-green-50 px-3 py-2 text-sm">
                <span
                  >Coupon <b>{{ c.coupon_code }}</b> applied</span
                >
                <button
                  class="font-semibold text-red-600"
                  [disabled]="cart.busy()"
                  (click)="cart.removeCoupon()"
                >
                  Remove
                </button>
              </div>
            } @else {
              <form class="flex gap-2" (submit)="$event.preventDefault(); applyCoupon()">
                <input
                  class="input uppercase"
                  placeholder="Coupon code"
                  aria-label="Coupon code"
                  maxlength="40"
                  [value]="coupon()"
                  (input)="coupon.set($any($event.target).value)"
                />
                <button class="btn-dark shrink-0" [disabled]="cart.busy() || !coupon().trim()">
                  Apply
                </button>
              </form>
            }
            @if (c.coupon_error) {
              <p class="field-error">{{ c.coupon_error }}</p>
            }

            <dl class="space-y-2 text-sm">
              <div class="flex justify-between">
                <dt>Subtotal ({{ c.item_count }} items)</dt>
                <dd>{{ c.subtotal | taka }}</dd>
              </div>
              @if (+c.discount > 0) {
                <div class="flex justify-between text-green-700">
                  <dt>Discount</dt>
                  <dd>−{{ c.discount | taka }}</dd>
                </div>
              }
              <div class="flex justify-between text-muted">
                <dt>Delivery</dt>
                <dd>Calculated at checkout</dd>
              </div>
            </dl>
            @if (remainingForFreeShipping() > 0) {
              <p class="rounded bg-brand-50 p-2 text-xs">
                Add {{ remainingForFreeShipping() | taka }} more for <b>free delivery</b>.
              </p>
            } @else {
              <p class="rounded bg-green-50 p-2 text-xs text-green-700">
                🎉 You've unlocked free delivery!
              </p>
            }
            <a routerLink="/checkout" class="btn-primary w-full py-3">Proceed to checkout</a>
            <a
              routerLink="/shop"
              class="block text-center text-sm font-semibold text-muted hover:text-brand-600"
              >Continue shopping</a
            >
            <p class="text-center text-xs text-muted">
              📦 Discreet packaging · 💵 Cash on delivery
            </p>
          </aside>
        </div>
      }
    </div>
  `,
})
export class CartPage {
  protected readonly cart = inject(CartStore);
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly coupon = signal('');
  protected readonly remainingForFreeShipping = computed(() => {
    const c = this.cart.cart();
    if (!c || c.free_shipping) return 0;
    return Math.max(0, FREE_SHIPPING_THRESHOLD - (Number(c.subtotal) - Number(c.discount)));
  });

  constructor() {
    inject(Seo).set('Shopping cart');
  }

  protected maxQty(available: number): number {
    return Math.min(MAX_LINE_QTY, available);
  }

  protected async applyCoupon(): Promise<void> {
    const code = this.coupon().trim().toUpperCase();
    if (!code) return;
    if (await this.cart.applyCoupon(code)) this.coupon.set('');
  }
}
