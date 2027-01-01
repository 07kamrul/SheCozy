import { ChangeDetectionStrategy, Component, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { TakaPipe } from '@shecozy/core/format';
import { PaginationComponent } from '@shecozy/shared/pagination';
import { CustomersApi, PAGE_SIZE } from '../../core/admin.services';
import { StatusBadgeComponent } from '../../shared/ui';

@Component({
  selector: 'sca-customers-page',
  imports: [RouterLink, DatePipe, TakaPipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-400">CRM</p>
        <h1 class="admin-display mt-0.5 text-3xl">Customers</h1>
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <input
          class="input w-full rounded-full sm:w-64"
          type="search"
          placeholder="Name, phone or email"
          aria-label="Search customers"
          [value]="q()"
          (change)="q.set($any($event.target).value)"
        />
        <select
          class="input w-full rounded-full sm:w-36"
          aria-label="Status"
          (change)="status.set($any($event.target).value)"
        >
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>
    </div>

    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full">
          <thead>
            <tr>
              <th class="th-sc">Customer</th>
              <th class="th-sc">Phone</th>
              <th class="th-sc text-right">Orders</th>
              <th class="th-sc text-right">Spent</th>
              <th class="th-sc text-right">Refused</th>
              <th class="th-sc">Joined</th>
              <th class="th-sc">Status</th>
            </tr>
          </thead>
          <tbody>
            @if (customers.isLoading() && !customers.hasValue()) {
              @for (i of [1, 2, 3, 4, 5]; track i) {
                <tr>
                  <td class="td-sc" colspan="7"><div class="skeleton h-7"></div></td>
                </tr>
              }
            }
            @for (c of customers.value()?.items ?? []; track c.id) {
              <tr class="transition hover:bg-surface-low/65">
                <td class="td-sc">
                  <a
                    [routerLink]="['/customers', c.id]"
                    class="font-bold text-ink hover:text-brand-500 hover:underline"
                  >
                    {{ c.full_name || 'Unnamed' }}
                  </a>
                  @if (c.email) {
                    <p class="mt-0.5 text-xs text-muted">{{ c.email }}</p>
                  }
                </td>
                <td class="td-sc font-mono text-xs text-ink">{{ c.phone ?? '—' }}</td>
                <td class="td-sc text-right tabular-nums">{{ c.orders_count ?? 0 }}</td>
                <td class="td-sc text-right font-bold tabular-nums">
                  {{ c.total_spent ?? 0 | taka }}
                </td>
                <td
                  class="td-sc text-right font-semibold tabular-nums"
                  [class.text-error]="(c.refused_count ?? 0) > 0"
                >
                  {{ c.refused_count ?? 0 }}
                </td>
                <td class="td-sc text-muted">{{ c.created_at | date: 'd MMM y' }}</td>
                <td class="td-sc"><sca-status [value]="c.status" /></td>
              </tr>
            } @empty {
              @if (!customers.isLoading()) {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="7">No customers found.</td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (customers.error()) {
      <p class="field-error mt-3">
        Could not load customers.
        <button type="button" class="underline" (click)="customers.reload()">Retry</button>
      </p>
    }
    @if (customers.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="page()"
        [total]="customers.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class CustomersPage {
  private readonly api = inject(CustomersApi);
  protected readonly pageSize = PAGE_SIZE;
  protected readonly q = signal('');
  protected readonly status = signal('');
  protected readonly page = linkedSignal(() => (this.q(), this.status(), 1));

  protected readonly customers = rxResource({
    params: () => ({ q: this.q() || null, status: this.status() || null, page: this.page() }),
    stream: ({ params }) => this.api.list(params),
  });
}
