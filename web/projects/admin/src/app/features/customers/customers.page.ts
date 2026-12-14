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
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Customers</h1>
      <div class="flex gap-2">
        <input
          class="input w-64"
          type="search"
          placeholder="Name, phone or email"
          aria-label="Search customers"
          [value]="q()"
          (change)="q.set($any($event.target).value)"
        />
        <select
          class="input w-36"
          aria-label="Status"
          (change)="status.set($any($event.target).value)"
        >
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>
    </div>
    <div class="card overflow-x-auto">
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
          @for (c of customers.value()?.items ?? []; track c.id) {
            <tr class="hover:bg-gray-50">
              <td class="td-sc">
                <a [routerLink]="['/customers', c.id]" class="font-semibold hover:text-brand-600">{{
                  c.full_name || 'Unnamed'
                }}</a>
                @if (c.email) {
                  <div class="text-xs text-muted">{{ c.email }}</div>
                }
              </td>
              <td class="td-sc">{{ c.phone ?? '—' }}</td>
              <td class="td-sc text-right">{{ c.orders_count ?? 0 }}</td>
              <td class="td-sc text-right">{{ c.total_spent ?? 0 | taka }}</td>
              <td class="td-sc text-right" [class.text-red-600]="(c.refused_count ?? 0) > 0">
                {{ c.refused_count ?? 0 }}
              </td>
              <td class="td-sc">{{ c.created_at | date: 'd MMM y' }}</td>
              <td class="td-sc"><sca-status [value]="c.status" /></td>
            </tr>
          } @empty {
            <tr>
              <td class="td-sc py-8 text-center text-muted" colspan="7">
                {{ customers.isLoading() ? 'Loading…' : 'No customers found.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (customers.error()) {
      <p class="field-error mt-2">
        Could not load customers.
        <button class="underline" (click)="customers.reload()">Retry</button>
      </p>
    }
    @if (customers.hasValue()) {
      <sc-pagination
        class="mt-4 block"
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
