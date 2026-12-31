import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { CartStore } from '../../core/cart.store';
import { TakaPipe } from '../../core/format';
import { Seo } from '../../core/seo';
import { TPipe } from '../../core/t.pipe';
import { FreeDeliveryNoteComponent } from '../../shared/free-delivery-note';
import { IconComponent } from '../../shared/icon';
import { QtyStepperComponent } from '../../shared/qty-stepper';
import { EmptyStateComponent } from '../../shared/state-views';

@Component({
  selector: 'sc-cart-page',
  imports: [
    EmptyStateComponent,
    FreeDeliveryNoteComponent,
    IconComponent,
    NgOptimizedImage,
    QtyStepperComponent,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-6 lg:py-10">
      <h1 class="page-title mb-6">{{ 'cart.title' | t }}</h1>
      @let c = cart.cart();
      @if (!c || c.items.length === 0) {
        <sc-empty
          [title]="'cart.empty' | t"
          [text]="'cart.emptyText' | t"
          ctaLink="/shop"
          [ctaLabel]="'cart.start' | t"
        />
      } @else {
        <div class="grid gap-8 lg:grid-cols-[1fr_24rem] lg:gap-12">
          <ul class="card self-start divide-y divide-line px-4 sm:px-6">
            @for (line of c.items; track line.id) {
              <li class="flex gap-4 py-5 sm:gap-6">
                <a
                  [routerLink]="['/product', line.product_slug]"
                  class="relative aspect-[3/4] w-24 shrink-0 self-start overflow-hidden rounded-md bg-brand-50 sm:w-28"
                >
                  <img
                    [ngSrc]="line.image_url || placeholder"
                    [alt]="line.product_name"
                    fill
                    sizes="15vw"
                    class="object-cover"
                  />
                </a>
                <div class="flex min-w-0 flex-1 flex-col">
                  <div class="flex items-start justify-between gap-2">
                    <a
                      [routerLink]="['/product', line.product_slug]"
                      class="line-clamp-2 font-bold hover:text-brand-600"
                      >{{ line.product_name }}</a
                    >
                    <button
                      type="button"
                      class="icon-btn -mr-3 -mt-2.5 text-muted"
                      [disabled]="cart.busy()"
                      [attr.aria-label]="'cart.remove' | t: { name: line.product_name }"
                      (click)="cart.remove(line.id)"
                    >
                      <sc-icon name="trash" />
                    </button>
                  </div>
                  <p class="text-sm text-muted">{{ line.variant_label }}</p>
                  <p class="mt-1 text-sm">
                    {{ line.unit_price | taka }}
                    @if (line.compare_at_price && +line.compare_at_price > +line.unit_price) {
                      <s class="ml-1 text-muted">{{ line.compare_at_price | taka }}</s>
                    }
                  </p>
                  @if (line.warning) {
                    <p class="mt-1 text-xs font-semibold text-warning">{{ line.warning }}</p>
                  }
                  <div class="mt-auto flex items-center justify-between gap-3 pt-3">
                    <sc-qty-stepper
                      [qty]="line.qty"
                      [max]="line.available"
                      [disabled]="cart.busy()"
                      (qtyChange)="cart.setQty(line.id, $event)"
                    />
                    <p class="text-base font-bold text-brand-500">{{ line.line_total | taka }}</p>
                  </div>
                </div>
              </li>
            }
          </ul>

          <aside class="card-soft h-fit space-y-5 p-5 sm:p-6 lg:sticky lg:top-40">
            <h2 class="card-title">{{ 'checkout.summary' | t }}</h2>
            <sc-free-delivery-note [cart]="c" class="block" />
            @if (c.coupon_code) {
              <div
                class="flex items-center justify-between gap-2 rounded-md bg-success-soft py-1 pl-4 pr-1 text-sm text-success"
              >
                <span>{{ 'cart.couponApplied' | t: { code: c.coupon_code } }}</span>
                <button
                  type="button"
                  class="min-h-10 rounded-full px-3 font-semibold underline"
                  [disabled]="cart.busy()"
                  (click)="cart.removeCoupon()"
                >
                  {{ 'checkout.removeCoupon' | t }}
                </button>
              </div>
            } @else {
              <form class="flex gap-2" (submit)="$event.preventDefault(); applyCoupon()">
                <input
                  class="input"
                  [class.uppercase]="coupon()"
                  [placeholder]="'cart.coupon' | t"
                  [attr.aria-label]="'cart.coupon' | t"
                  name="coupon"
                  autocomplete="off"
                  maxlength="40"
                  [value]="coupon()"
                  (input)="coupon.set($any($event.target).value)"
                />
                <button class="btn-quiet shrink-0" [disabled]="cart.busy() || !coupon().trim()">
                  {{ 'checkout.applyCoupon' | t }}
                </button>
              </form>
            }
            @if (c.coupon_error) {
              <p class="field-error">{{ c.coupon_error }}</p>
            }

            <dl class="space-y-2">
              <div class="flex justify-between gap-4">
                <dt>{{ 'cart.subtotalItems' | t: { count: c.item_count } }}</dt>
                <dd class="font-semibold">{{ c.subtotal | taka }}</dd>
              </div>
              @if (+c.discount > 0) {
                <div class="flex justify-between gap-4 text-success">
                  <dt>{{ 'cart.discount' | t }}</dt>
                  <dd>−{{ c.discount | taka }}</dd>
                </div>
              }
              <div class="text-sm text-muted">
                <dt class="sr-only">{{ 'cart.delivery' | t }}</dt>
                <dd>{{ 'cart.deliveryLater' | t }}</dd>
              </div>
            </dl>
            <a routerLink="/checkout" class="btn-primary w-full text-base">{{
              'cart.toCheckout' | t
            }}</a>
            <a
              routerLink="/shop"
              class="block py-1 text-center text-sm font-semibold text-brand-600 underline-offset-4 hover:underline"
              >{{ 'cart.continue' | t }}</a
            >
            <ul class="space-y-2 border-t border-line pt-4 text-sm text-muted">
              <li class="flex items-center gap-2">
                <sc-icon name="package" class="text-brand-400" />{{ 'promise.packagingText' | t }}
              </li>
              <li class="flex items-center gap-2">
                <sc-icon name="hand-coins" class="text-brand-400" />{{ 'promise.codText' | t }}
              </li>
            </ul>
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

  constructor() {
    inject(Seo).set('Shopping cart');
  }

  protected async applyCoupon(): Promise<void> {
    const code = this.coupon().trim().toUpperCase();
    if (!code) return;
    if (await this.cart.applyCoupon(code)) this.coupon.set('');
  }
}
