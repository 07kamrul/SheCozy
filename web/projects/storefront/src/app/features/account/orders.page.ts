import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage } from '../../core/api';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { OrderStatusPipe, TakaPipe, statusLook } from '../../core/format';
import { messageOf } from '../../core/i18n.store';
import { LocalDatePipe } from '../../core/local-date';
import { PaymentMethodPipe } from '../../core/payment-methods';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { ORDER_TEXT } from '../../shared/order.text';
import { PaginationComponent } from '../../shared/pagination';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { ORDERS_TEXT } from './orders.text';

@Component({
  selector: 'sc-orders-page',
  imports: [
    EmptyStateComponent,
    ErrorStateComponent,
    LocalDatePipe,
    OrderStatusPipe,
    PaginationComponent,
    PaymentMethodPipe,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title mb-5">{{ 'account.orders' | t }}</h1>
    @if (orders.error()) {
      <sc-error [message]="errorText()" (retry)="orders.reload()" />
    } @else if (orders.isLoading() && !orders.hasValue()) {
      <div class="grid gap-4 md:grid-cols-2">
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="skeleton h-40 rounded-card"></div>
        }
      </div>
    } @else if (orders.hasValue() && orders.value().items.length === 0) {
      <sc-empty [title]="text.none | t" [text]="text.noneText | t" ctaLink="/shop" />
    } @else if (orders.hasValue()) {
      <ul class="grid gap-4 md:grid-cols-2">
        @for (o of orders.value().items; track o.code) {
          <li class="card relative p-5 transition hover:shadow-md">
            <div class="flex gap-4 border-b border-line pb-4">
              <img
                [src]="o.first_image || placeholder"
                alt=""
                class="h-20 w-15 shrink-0 rounded-md bg-brand-50 object-cover"
                loading="lazy"
              />
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h2 class="font-sans text-lg font-bold">
                    {{ orderText.title | t: { code: o.code } }}
                  </h2>
                  <span class="badge" [class]="statusLook(o.status)">{{
                    o.status | orderStatus
                  }}</span>
                </div>
                <p class="mt-1 text-sm text-muted">
                  {{ orderText.placed | t: { date: (o.created_at | localDate) } }} ·
                  {{
                    (o.item_count === 1 ? text.oneItem : text.items) | t: { count: o.item_count }
                  }}
                </p>
                <p class="text-sm text-muted">{{ o.payment_method | paymentMethod }}</p>
              </div>
            </div>
            <div class="flex items-center justify-between gap-3 pt-3">
              <p class="text-sm font-bold">{{ text.total | t }} {{ o.grand_total | taka }}</p>
              <a
                [routerLink]="o.code"
                class="btn-outline px-5 text-xs active:scale-none! after:absolute after:inset-0"
                [attr.aria-label]="text.viewCode | t: { code: o.code }"
                >{{ text.view | t }}</a
              >
            </div>
          </li>
        }
      </ul>
      <sc-pagination
        class="mt-8 block"
        [page]="page()"
        [total]="orders.value().meta.total"
        [limit]="10"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class OrdersPage {
  private readonly service = inject(OrderService);
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly statusLook = statusLook;
  protected readonly text = ORDERS_TEXT;
  protected readonly orderText = ORDER_TEXT;
  protected readonly page = signal(1);
  protected readonly orders = rxResource({
    params: () => this.page(),
    stream: ({ params }) => this.service.myOrders(params),
  });
  protected readonly errorText = computed(() => errorMessage(this.orders.error()));

  constructor() {
    inject(Seo).set(messageOf('account.orders'));
  }
}
