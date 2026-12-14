import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';

import { TakaPipe } from '@shecozy/core/format';
import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { PAGE_SIZE, PurchasingApi } from '../../core/admin.services';
import { PurchaseOrder } from '../../core/admin.types';
import { StatusBadgeComponent } from '../../shared/ui';

/** Goods value + landed costs. */
export function poTotal(po: PurchaseOrder): number {
  const goods = po.items.reduce((sum, i) => sum + i.qty_ordered * Number(i.unit_cost), 0);
  return goods + Number(po.shipping_cost) + Number(po.other_costs);
}

@Component({
  selector: 'sca-purchase-orders-page',
  imports: [RouterLink, DatePipe, TakaPipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Purchase orders</h1>
      <div class="flex gap-2">
        <select
          class="input w-44"
          aria-label="Status"
          (change)="status.set($any($event.target).value)"
        >
          <option value="">All statuses</option>
          <option value="draft">Draft</option>
          <option value="ordered">Ordered</option>
          <option value="partially_received">Partially received</option>
          <option value="received">Received</option>
          <option value="cancelled">Cancelled</option>
        </select>
        @if (canWrite()) {
          <a routerLink="/purchase-orders/new" class="btn-primary">+ New PO</a>
        }
      </div>
    </div>
    <div class="card overflow-x-auto">
      <table class="w-full">
        <thead>
          <tr>
            <th class="th-sc">PO</th>
            <th class="th-sc">Supplier</th>
            <th class="th-sc">Created</th>
            <th class="th-sc">Expected</th>
            <th class="th-sc text-right">Total</th>
            <th class="th-sc text-right">Paid</th>
            <th class="th-sc">Status</th>
          </tr>
        </thead>
        <tbody>
          @for (po of orders.value()?.items ?? []; track po.id) {
            <tr class="hover:bg-gray-50">
              <td class="td-sc">
                <a
                  [routerLink]="['/purchase-orders', po.id]"
                  class="font-semibold text-brand-600 hover:underline"
                  >{{ po.code }}</a
                >
              </td>
              <td class="td-sc">{{ supplierName(po.supplier_id) }}</td>
              <td class="td-sc">{{ po.created_at | date: 'd MMM y' }}</td>
              <td class="td-sc">{{ po.expected_at ? (po.expected_at | date: 'd MMM y') : '—' }}</td>
              <td class="td-sc text-right">{{ total(po) | taka }}</td>
              <td class="td-sc text-right">{{ po.amount_paid | taka }}</td>
              <td class="td-sc"><sca-status [value]="po.status" /></td>
            </tr>
          } @empty {
            <tr>
              <td class="td-sc py-8 text-center text-muted" colspan="7">
                {{ orders.isLoading() ? 'Loading…' : 'No purchase orders.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (orders.error()) {
      <p class="field-error mt-2">
        Could not load purchase orders.
        <button class="underline" (click)="orders.reload()">Retry</button>
      </p>
    }
    @if (orders.hasValue()) {
      <sc-pagination
        class="mt-4 block"
        [page]="page()"
        [total]="orders.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class PurchaseOrdersPage {
  private readonly api = inject(PurchasingApi);
  private readonly auth = inject(AdminAuth);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly total = poTotal;
  protected readonly canWrite = computed(() => this.auth.can('purchasing.write'));
  protected readonly status = signal('');
  protected readonly page = linkedSignal(() => (this.status(), 1));
  protected readonly orders = rxResource({
    params: () => ({ status: this.status() || null, page: this.page() }),
    stream: ({ params }) => this.api.list(params),
  });
  private readonly suppliers = rxResource({
    stream: () => this.api.suppliers().pipe(map((r) => r.items)),
  });

  protected supplierName(id: number): string {
    return this.suppliers.value()?.find((s) => s.id === id)?.name ?? `#${id}`;
  }
}
