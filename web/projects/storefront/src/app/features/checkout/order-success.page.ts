import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { Analytics } from '../../core/analytics.service';
import { purchaseFromOrder } from '../../core/analytics-events';
import { Order } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { OrderStatusPipe, TakaPipe } from '../../core/format';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { IconComponent } from '../../shared/icon';
import { OrderDetailsComponent } from '../../shared/order-details';

const PAYMENT_LABELS: Record<string, string> = {
  cod: 'Cash on delivery',
  bkash: 'bKash',
  sslcommerz: 'Card / Mobile banking',
};

@Component({
  selector: 'sc-order-success-page',
  imports: [IconComponent, RouterLink, TakaPipe, OrderStatusPipe, OrderDetailsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-3xl py-8">
      <div class="card p-6 text-center">
        <div
          class="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-800"
          aria-hidden="true"
        >
          <sc-icon name="check" class="size-8" />
        </div>
        <h1 class="text-3xl">Thank you for your order!</h1>
        <p class="mt-1 text-muted">
          Your order number is <b class="text-ink">{{ code() }}</b>
        </p>
        <p class="mt-3 text-sm">
          We'll call or SMS you to confirm, then pack your order in plain, discreet packaging.
        </p>
      </div>

      @if (order(); as o) {
        <section class="card mt-5 p-5">
          <div class="grid gap-3 text-sm sm:grid-cols-2">
            <p>
              <span class="text-muted">Status:&ngsp;</span><b>{{ o.status | orderStatus }}</b>
            </p>
            <p>
              <span class="text-muted">Payment:&ngsp;</span>
              <b>{{ paymentLabel(o.payment_method) }}</b> ({{ o.payment_status }})
            </p>
            <p class="sm:col-span-2">
              <span class="text-muted">Deliver to:</span> {{ o.customer_name }},
              {{ o.address_text }}
            </p>
          </div>
          <div class="mt-4"><sc-order-details [items]="o.items" /></div>
          <dl class="mt-4 space-y-1 border-t border-line pt-3 text-sm">
            <div class="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{{ o.subtotal | taka }}</dd>
            </div>
            @if (+o.discount_total > 0) {
              <div class="flex justify-between text-green-700">
                <dt>Discount</dt>
                <dd>−{{ o.discount_total | taka }}</dd>
              </div>
            }
            <div class="flex justify-between">
              <dt>Delivery</dt>
              <dd>{{ o.shipping_fee | taka }}</dd>
            </div>
            <div class="flex justify-between text-base font-bold">
              <dt>Total</dt>
              <dd class="text-brand-600">{{ o.grand_total | taka }}</dd>
            </div>
          </dl>
        </section>
      } @else if (fetched.isLoading()) {
        <div class="skeleton mt-5 h-48"></div>
      }

      <div class="mt-6 flex flex-wrap justify-center gap-3">
        <a routerLink="/track-order" [queryParams]="{ code: code() }" class="btn-outline"
          >Track this order</a
        >
        @if (isLoggedIn()) {
          <a routerLink="/account/orders" class="btn-outline">My orders</a>
        }
        <a routerLink="/shop" class="btn-primary">Continue shopping</a>
      </div>
    </div>
  `,
})
export class OrderSuccessPage {
  private readonly auth = inject(AuthStore);
  private readonly orders = inject(OrderService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly code = input.required<string>();
  protected readonly isLoggedIn = this.auth.isLoggedIn;

  /** Passed via router state right after checkout. */
  private readonly fromState: Order | null = this.isBrowser
    ? ((history.state?.order as Order | undefined) ?? null)
    : null;

  /** After a gateway redirect there is no state; signed-in shoppers can still see details. */
  protected readonly fetched = rxResource({
    params: () => (!this.fromState && this.auth.isLoggedIn() ? this.code() : undefined),
    stream: ({ params }) => this.orders.myOrder(params),
  });

  protected readonly order = computed<Order | null>(() => {
    if (this.fromState && this.fromState.code === this.code()) return this.fromState;
    return this.fetched.hasValue() ? this.fetched.value() : null;
  });

  constructor() {
    inject(Seo).set('Order confirmed');
    // A gateway redirect lands here in a fresh page load; make sure the old cart is gone.
    inject(CartStore).reset();
    const analytics = inject(Analytics);
    effect(() => {
      const o = this.order();
      if (o && o.code === this.code()) {
        const event = purchaseFromOrder(o);
        if (event.type === 'purchase') analytics.trackPurchaseOnce(event);
      }
    });
  }

  protected paymentLabel(method: string): string {
    return PAYMENT_LABELS[method] ?? method;
  }
}
