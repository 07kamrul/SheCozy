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
import { OrderStatusPipe, TakaPipe, paymentLabel } from '../../core/format';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { IconComponent } from '../../shared/icon';
import { OrderItemsComponent } from '../../shared/order-items';
import { OrderTotalsComponent } from '../../shared/order-totals';

@Component({
  selector: 'sc-order-success-page',
  imports: [
    IconComponent,
    RouterLink,
    TakaPipe,
    OrderStatusPipe,
    OrderItemsComponent,
    OrderTotalsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-2xl py-10 sm:py-16">
      <section class="card-soft p-6 text-center sm:p-8">
        <span
          class="mx-auto flex size-16 items-center justify-center rounded-full bg-success-soft text-success"
          aria-hidden="true"
        >
          <sc-icon name="check" class="size-8" />
        </span>
        <h1 class="page-title mt-5">Thank you for your order!</h1>
        <p class="mt-3">
          Order <b>{{ code() }}</b>
          @if (order(); as o) {
            · {{ paymentLabel(o.payment_method) }} ({{ o.grand_total | taka }})
          }
        </p>
        <div class="mt-5 rounded-md border border-line bg-white p-4 text-left text-sm">
          <p class="font-bold">Packed in a plain box</p>
          <p class="mt-1 text-muted">
            We'll call or SMS you to confirm, then pack your order in plain, discreet packaging.
          </p>
        </div>
        <div class="mt-6 flex flex-wrap justify-center gap-3">
          <a routerLink="/track-order" [queryParams]="{ code: code() }" class="btn-primary"
            >Track order</a
          >
          <a routerLink="/shop" class="btn-quiet">Continue shopping</a>
          @if (isLoggedIn()) {
            <a routerLink="/account/orders" class="btn-quiet">My orders</a>
          }
        </div>
      </section>

      @if (order(); as o) {
        <section class="card mt-6 p-5 sm:p-6">
          <h2 class="card-title">Order details</h2>
          <div class="mt-3 grid gap-2 border-b border-line pb-5 text-sm sm:grid-cols-2">
            <p>
              <span class="text-muted">Status:&ngsp;</span><b>{{ o.status | orderStatus }}</b>
            </p>
            <p>
              <span class="text-muted">Payment:&ngsp;</span
              ><b class="capitalize">{{ o.payment_status.replaceAll('_', ' ') }}</b>
            </p>
            <p class="sm:col-span-2">
              <span class="text-muted">Deliver to:</span> {{ o.customer_name }},
              {{ o.address_text }}
            </p>
          </div>
          <sc-order-items class="my-5" [items]="o.items" />
          <sc-order-totals class="border-t border-line pt-4" [totals]="o" />
        </section>
      } @else if (fetched.isLoading()) {
        <div class="skeleton mt-6 h-48"></div>
      }
    </div>
  `,
})
export class OrderSuccessPage {
  private readonly auth = inject(AuthStore);
  private readonly orders = inject(OrderService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly code = input.required<string>();
  protected readonly paymentLabel = paymentLabel;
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
}
