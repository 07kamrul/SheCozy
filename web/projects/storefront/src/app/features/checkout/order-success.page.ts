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
      <section
        class="rounded-3xl border border-line/65 bg-linear-to-b from-brand-100/75 via-white to-white p-7 text-center shadow-md sm:p-10"
      >
        <span
          class="mx-auto flex size-16 items-center justify-center rounded-full border border-success/20 bg-success-soft text-success shadow-sm"
          aria-hidden="true"
        >
          <sc-icon name="check" class="size-8" />
        </span>
        <h1 class="page-title mt-5">Thank you for your order!</h1>
        <p class="mt-3 text-sm text-muted">
          Order
          <b
            class="mx-1 rounded-full bg-brand-100 px-3 py-0.5 font-mono text-sm text-brand-500"
            >{{ code() }}</b
          >
          @if (order(); as o) {
            · {{ paymentLabel(o.payment_method) }}
            <span class="font-semibold text-plum tabular-nums">({{ o.grand_total | taka }})</span>
          }
        </p>
        <div
          class="mt-6 flex items-start gap-3 rounded-2xl border border-line/60 bg-brand-50/80 p-4 text-left text-sm"
        >
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-brand-500 shadow-xs"
          >
            <sc-icon name="package" class="size-4" />
          </span>
          <div>
            <p class="font-semibold text-plum">Packed discreetly in a plain box</p>
            <p class="mt-0.5 text-xs leading-relaxed text-muted">
              We'll call or SMS you to confirm, then pack your order in plain, confidential packaging.
            </p>
          </div>
        </div>
        <div class="mt-7 flex flex-wrap justify-center gap-3">
          <a routerLink="/track-order" [queryParams]="{ code: code() }" class="btn-primary px-7"
            >Track order</a
          >
          <a routerLink="/shop" class="btn-quiet">Continue shopping</a>
          @if (isLoggedIn()) {
            <a routerLink="/account/orders" class="btn-quiet">My orders</a>
          }
        </div>
      </section>

      @if (order(); as o) {
        <section class="card mt-6 rounded-3xl p-6 sm:p-7">
          <h2 class="card-title">Order details</h2>
          <div class="mt-3 grid gap-2 border-b border-line/60 pb-5 text-sm sm:grid-cols-2">
            <p>
              <span class="text-muted">Status:&ngsp;</span
              ><b class="text-plum">{{ o.status | orderStatus }}</b>
            </p>
            <p>
              <span class="text-muted">Payment:&ngsp;</span
              ><b class="capitalize text-plum">{{ o.payment_status.replaceAll('_', ' ') }}</b>
            </p>
            <p class="sm:col-span-2">
              <span class="text-muted">Deliver to:</span> {{ o.customer_name }},
              {{ o.address_text }}
            </p>
          </div>
          <sc-order-items class="my-5" [items]="o.items" />
          <sc-order-totals class="border-t border-line/60 pt-4" [totals]="o" />
        </section>
      } @else if (fetched.isLoading()) {
        <div class="skeleton mt-6 h-48 rounded-3xl"></div>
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
