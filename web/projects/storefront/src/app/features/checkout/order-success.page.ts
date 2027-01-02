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
import { NamedPipe, OrderStatusPipe, TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { PaymentMethodPipe } from '../../core/payment-methods';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { OrderItemsComponent } from '../../shared/order-items';
import { OrderTotalsComponent } from '../../shared/order-totals';
import { ORDER_TEXT, PAYMENT_STATUS } from '../../shared/order.text';
import { ORDER_SUCCESS_TEXT } from './order-success.text';

@Component({
  selector: 'sc-order-success-page',
  imports: [
    IconComponent,
    NamedPipe,
    OrderItemsComponent,
    OrderStatusPipe,
    OrderTotalsComponent,
    PaymentMethodPipe,
    RouterLink,
    TakaPipe,
    TPipe,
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
        <h1 class="page-title mt-5">{{ text.thanks | t }}</h1>
        <p class="mt-3 text-sm text-muted">
          {{ text.order | t }}
          <b
            class="mx-1 rounded-full bg-brand-100 px-3 py-0.5 font-mono text-sm text-brand-500"
            >{{ code() }}</b
          >
          @if (order(); as o) {
            · {{ o.payment_method | paymentMethod }}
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
            <p class="font-semibold text-plum">{{ text.packed | t }}</p>
            <p class="mt-0.5 text-xs leading-relaxed text-muted">{{ text.next | t }}</p>
          </div>
        </div>
        <div class="mt-7 flex flex-wrap justify-center gap-3">
          <a routerLink="/track-order" [queryParams]="{ code: code() }" class="btn-primary px-7">{{
            'topbar.track' | t
          }}</a>
          <a routerLink="/shop" class="btn-quiet">{{ 'cart.continue' | t }}</a>
          @if (isLoggedIn()) {
            <a routerLink="/account/orders" class="btn-quiet">{{ 'account.orders' | t }}</a>
          }
        </div>
      </section>

      @if (order(); as o) {
        <section class="card mt-6 rounded-3xl p-6 sm:p-7">
          <h2 class="card-title">{{ orderText.details | t }}</h2>
          <div class="mt-3 grid gap-2 border-b border-line/60 pb-5 text-sm sm:grid-cols-2">
            <p>
              <span class="text-muted">{{ text.status | t }}</span
              >&ngsp;<b class="text-plum">{{ o.status | orderStatus }}</b>
            </p>
            <p>
              <span class="text-muted">{{ text.payment | t }}</span
              >&ngsp;<b class="text-plum">{{ o.payment_status | named: paymentStatus }}</b>
            </p>
            <p class="sm:col-span-2">
              <span class="text-muted">{{ text.deliverTo | t }}</span> {{ o.customer_name }},
              {{ i18n.pick(o.address_text, o.address_text_bn) }}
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
  protected readonly i18n = inject(I18nStore);

  readonly code = input.required<string>();
  protected readonly text = ORDER_SUCCESS_TEXT;
  protected readonly orderText = ORDER_TEXT;
  protected readonly paymentStatus = PAYMENT_STATUS;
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
    inject(Seo).set(ORDER_SUCCESS_TEXT.pageTitle);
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
