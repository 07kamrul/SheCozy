import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage } from '../../core/api';
import { OrderStatusPipe, TakaPipe } from '../../core/format';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { PaginationComponent } from '../../shared/pagination';
import { PLACEHOLDER_IMAGE } from '../../shared/product-card';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';

@Component({
  selector: 'sc-orders-page',
  imports: [
    RouterLink,
    DatePipe,
    TakaPipe,
    OrderStatusPipe,
    PaginationComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-4 text-xl font-bold">My orders</h1>
    @if (orders.error()) {
      <sc-error [message]="errorText()" (retry)="orders.reload()" />
    } @else if (orders.isLoading() && !orders.hasValue()) {
      <div class="space-y-3">
        @for (i of [1, 2, 3]; track i) {
          <div class="skeleton h-24"></div>
        }
      </div>
    } @else if (orders.hasValue() && orders.value().items.length === 0) {
      <sc-empty
        title="No orders yet"
        text="When you place an order it will show up here."
        ctaLink="/shop"
      />
    } @else if (orders.hasValue()) {
      <ul class="space-y-3">
        @for (o of orders.value().items; track o.code) {
          <li>
            <a
              [routerLink]="o.code"
              class="card flex items-center gap-4 p-4 transition hover:shadow-md"
            >
              <img
                [src]="o.first_image || placeholder"
                alt=""
                class="h-16 w-12 shrink-0 rounded bg-brand-50 object-cover"
                loading="lazy"
              />
              <div class="min-w-0 flex-1 text-sm">
                <p class="font-bold">{{ o.code }}</p>
                <p class="text-muted">
                  {{ o.created_at | date: 'd MMM y' }} · {{ o.item_count }} item(s)
                </p>
              </div>
              <div class="text-right text-sm">
                <p class="font-bold">{{ o.grand_total | taka }}</p>
                <p class="font-semibold text-brand-600">{{ o.status | orderStatus }}</p>
              </div>
            </a>
          </li>
        }
      </ul>
      <sc-pagination
        class="mt-6 block"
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
  protected readonly page = signal(1);
  protected readonly orders = rxResource({
    params: () => this.page(),
    stream: ({ params }) => this.service.myOrders(params),
  });
  protected readonly errorText = computed(() => errorMessage(this.orders.error()));

  constructor() {
    inject(Seo).set('My orders');
  }
}
