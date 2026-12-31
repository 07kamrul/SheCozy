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
import { IconComponent } from '../../shared/icon';
import { StatusBadgeComponent } from '../../shared/ui';

/** Goods value + landed costs. */
export function poTotal(po: PurchaseOrder): number {
  const goods = po.items.reduce((sum, i) => sum + i.qty_ordered * Number(i.unit_cost), 0);
  return goods + Number(po.shipping_cost) + Number(po.other_costs);
}

@Component({
  selector: 'sca-purchase-orders-page',
  imports: [RouterLink, DatePipe, TakaPipe, PaginationComponent, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold tracking-tight text-ink">Purchase orders</h1>
      <div class="flex flex-wrap items-center gap-2.5">
        <select
          class="input w-full sm:w-44"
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
          <a routerLink="/purchase-orders/new" class="btn-primary py-2 text-xs sm:text-sm">
            <sca-icon name="plus" [size]="15" />
            <span>New PO</span>
          </a>
        }
      </div>
    </div>

    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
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
            @if (orders.isLoading() && !orders.hasValue()) {
              @for (i of [1, 2, 3, 4]; track i) {
                <tr>
                  <td class="td-sc" colspan="7"><div class="skeleton h-6"></div></td>
                </tr>
              }
            }
            @for (po of orders.value()?.items ?? []; track po.id) {
              <tr class="transition hover:bg-surface-low/65">
                <td class="td-sc">
                  <a
                    [routerLink]="['/purchase-orders', po.id]"
                    class="font-bold text-brand-500 hover:underline"
                  >
                    {{ po.code }}
                  </a>
                </td>
                <td class="td-sc font-medium text-ink">{{ supplierName(po.supplier_id) }}</td>
                <td class="td-sc text-muted">{{ po.created_at | date: 'd MMM y' }}</td>
                <td class="td-sc text-muted">
                  {{ po.expected_at ? (po.expected_at | date: 'd MMM y') : '—' }}
                </td>
                <td class="td-sc text-right font-bold tabular-nums">{{ total(po) | taka }}</td>
                <td class="td-sc text-right tabular-nums text-muted">{{ po.amount_paid | taka }}</td>
                <td class="td-sc"><sca-status [value]="po.status" /></td>
              </tr>
            } @empty {
              @if (!orders.isLoading()) {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="7">
                    No purchase orders.
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (orders.error()) {
      <p class="field-error mt-3">
        Could not load purchase orders.
        <button type="button" class="underline" (click)="orders.reload()">Retry</button>
      </p>
    }
    @if (orders.hasValue()) {
      <sc-pagination
        class="mt-5 block"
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
