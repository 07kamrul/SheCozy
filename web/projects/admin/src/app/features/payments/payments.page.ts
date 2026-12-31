import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { TakaPipe } from '@shecozy/core/format';
import { PaginationComponent } from '@shecozy/shared/pagination';
import { PAGE_SIZE, PaymentsAdminApi } from '../../core/admin.services';
import { StatusBadgeComponent } from '../../shared/ui';

/** The states of a payment on the server (payments/service.py). */
const STATUSES = ['', 'initiated', 'succeeded', 'failed', 'cancelled'] as const;
const METHODS = ['', 'cod', 'bkash', 'sslcommerz', 'nagad', 'cash', 'bank', 'cod_remittance'] as const;

@Component({
  selector: 'sca-payments-page',
  imports: [DatePipe, TakaPipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold tracking-tight text-ink">Payments</h1>
      <div class="flex flex-wrap items-center gap-2.5">
        <select
          class="input w-full sm:w-40"
          aria-label="Payment status"
          [value]="status()"
          (change)="status.set($any($event.target).value)"
        >
          <option value="">All statuses</option>
          @for (s of statuses.slice(1); track s) {
            <option [value]="s" class="capitalize">{{ s }}</option>
          }
        </select>
        <select
          class="input w-full sm:w-44"
          aria-label="Payment method"
          [value]="method()"
          (change)="method.set($any($event.target).value)"
        >
          <option value="">All methods</option>
          @for (m of methods.slice(1); track m) {
            <option [value]="m">{{ m.replaceAll('_', ' ').toUpperCase() }}</option>
          }
        </select>
      </div>
    </div>

    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full">
          <thead>
            <tr>
              <th class="th-sc">ID</th>
              <th class="th-sc">Order ID</th>
              <th class="th-sc">Method</th>
              <th class="th-sc">Reference / Txn ID</th>
              <th class="th-sc text-right">Amount</th>
              <th class="th-sc">Status</th>
              <th class="th-sc">Paid at</th>
              <th class="th-sc">Created</th>
            </tr>
          </thead>
          <tbody>
            @if (payments.isLoading() && !payments.hasValue()) {
              @for (i of [1, 2, 3, 4, 5]; track i) {
                <tr>
                  <td class="td-sc" colspan="8"><div class="skeleton h-6"></div></td>
                </tr>
              }
            }
            @for (p of payments.value()?.items ?? []; track p.id) {
              <tr class="transition hover:bg-surface-low/65">
                <td class="td-sc font-mono text-xs text-muted">#{{ p.id }}</td>
                <td class="td-sc font-mono text-xs font-semibold text-brand-500">
                  {{ p.order_id ? '#' + p.order_id : '—' }}
                </td>
                <td class="td-sc text-xs font-bold uppercase tracking-wide text-ink">
                  {{ p.method.replaceAll('_', ' ') }}
                </td>
                <td class="td-sc font-mono text-xs text-muted">
                  {{ p.provider_txn_id || p.provider_ref || '—' }}
                </td>
                <td class="td-sc text-right font-bold tabular-nums">{{ p.amount | taka }}</td>
                <td class="td-sc"><sca-status [value]="p.status" /></td>
                <td class="td-sc text-xs text-muted">
                  {{ p.paid_at ? (p.paid_at | date: 'd MMM y, h:mm a') : '—' }}
                </td>
                <td class="td-sc text-xs text-muted">
                  {{ p.created_at | date: 'd MMM y, h:mm a' }}
                </td>
              </tr>
            } @empty {
              @if (!payments.isLoading()) {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="8">
                    No payments match these filters.
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (payments.error()) {
      <p class="field-error mt-3">
        Could not load payments.
        <button type="button" class="underline" (click)="payments.reload()">Retry</button>
      </p>
    }
    @if (payments.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="page()"
        [total]="payments.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class PaymentsPage {
  private readonly api = inject(PaymentsAdminApi);
  protected readonly statuses = STATUSES;
  protected readonly methods = METHODS;
  protected readonly pageSize = PAGE_SIZE;

  protected readonly status = signal('');
  protected readonly method = signal('');
  protected readonly page = linkedSignal(() => (this.status(), this.method(), 1));

  protected readonly payments = rxResource({
    params: () => ({
      status: this.status() || null,
      method: this.method() || null,
      page: this.page(),
    }),
    stream: ({ params }) => this.api.list(params),
  });
}
