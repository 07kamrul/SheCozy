import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { TakaPipe } from '@shecozy/core/format';
import { AdminAuth } from '../../core/admin-auth';
import { CustomersApi } from '../../core/admin.services';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

@Component({
  selector: 'sca-customer-detail-page',
  imports: [RouterLink, DatePipe, TakaPipe, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/customers" class="text-sm font-semibold text-muted hover:text-brand-600"
      >← Customers</a
    >
    @if (customer.error()) {
      <div class="card mt-4 p-6 text-sm text-red-600">
        Could not load this customer.
        <button class="underline" (click)="customer.reload()">Retry</button>
      </div>
    } @else if (customer.value(); as c) {
      <div class="mt-3 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <h1 class="text-xl font-bold">{{ c.full_name || 'Unnamed customer' }}</h1>
          <sca-status [value]="c.status" />
        </div>
      </div>
      <div class="grid gap-4 lg:grid-cols-3">
        <section class="card space-y-2 p-4 text-sm">
          <h2 class="font-bold">Contact</h2>
          <p>
            📞 {{ c.phone ?? '—' }}
            @if (c.is_phone_verified) {
              <span class="text-green-700">✓ verified</span>
            }
          </p>
          <p>✉️ {{ c.email ?? '—' }}</p>
          <p class="text-muted">
            Joined {{ c.created_at | date: 'd MMM y' }} · Last login
            {{ c.last_login_at ? (c.last_login_at | date: 'd MMM y') : 'never' }}
          </p>
          <p class="text-muted">Marketing: {{ c.marketing_opt_in ? 'opted in' : 'no' }}</p>
        </section>
        <section class="card grid grid-cols-2 gap-3 p-4 text-center">
          <div>
            <p class="text-2xl font-bold">{{ c.orders_count ?? 0 }}</p>
            <p class="text-xs text-muted">Orders</p>
          </div>
          <div>
            <p class="text-2xl font-bold">{{ c.total_spent ?? 0 | taka }}</p>
            <p class="text-xs text-muted">Spent</p>
          </div>
          <div>
            <p class="text-2xl font-bold text-green-700">{{ c.delivered_count ?? 0 }}</p>
            <p class="text-xs text-muted">Delivered</p>
          </div>
          <div>
            <p class="text-2xl font-bold" [class.text-red-600]="(c.refused_count ?? 0) > 0">
              {{ c.refused_count ?? 0 }}
            </p>
            <p class="text-xs text-muted">Refused</p>
          </div>
        </section>
        @if (canWrite()) {
          <section class="card space-y-3 p-4">
            <h2 class="font-bold">
              {{ c.status === 'blocked' ? 'Unblock customer' : 'Block customer' }}
            </h2>
            <textarea
              class="input min-h-16"
              placeholder="Internal note (reason)"
              maxlength="500"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
            ></textarea>
            @if (c.status === 'blocked') {
              <button class="btn-outline w-full" [disabled]="busy()" (click)="setStatus('active')">
                Unblock
              </button>
            } @else {
              <button
                class="btn-outline w-full border-red-300 text-red-600"
                [disabled]="busy()"
                (click)="setStatus('blocked')"
              >
                Block — prevents login &amp; checkout
              </button>
            }
          </section>
        }
      </div>
      <section class="card mt-4 overflow-x-auto">
        <h2 class="p-4 pb-2 font-bold">Recent orders</h2>
        <table class="w-full">
          <thead>
            <tr>
              <th class="th-sc">Order</th>
              <th class="th-sc">Date</th>
              <th class="th-sc">Status</th>
              <th class="th-sc text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            @for (o of c.recent_orders ?? []; track o.code) {
              <tr>
                <td class="td-sc">
                  <a
                    [routerLink]="['/orders', o.code]"
                    class="font-semibold text-brand-600 hover:underline"
                    >{{ o.code }}</a
                  >
                </td>
                <td class="td-sc">{{ o.created_at | date: 'd MMM y' }}</td>
                <td class="td-sc"><sca-status [value]="o.status" /></td>
                <td class="td-sc text-right">{{ o.grand_total | taka }}</td>
              </tr>
            } @empty {
              <tr>
                <td class="td-sc text-center text-muted" colspan="4">No orders yet.</td>
              </tr>
            }
          </tbody>
        </table>
      </section>
    } @else {
      <div class="skeleton mt-4 h-64"></div>
    }
  `,
})
export class CustomerDetailPage {
  private readonly api = inject(CustomersApi);
  private readonly auth = inject(AdminAuth);
  private readonly runner = actionRunner();

  readonly id = input.required<string>();
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('customers.write'));
  protected readonly note = signal('');
  protected readonly customer = rxResource({
    params: () => Number(this.id()),
    stream: ({ params }) => this.api.get(params),
  });

  protected async setStatus(status: 'active' | 'blocked'): Promise<void> {
    if (status === 'blocked' && !confirm('Block this customer?')) return;
    const ok = await this.runner.run(
      () =>
        firstValueFrom(this.api.setStatus(Number(this.id()), status, this.note().trim() || null)),
      status === 'blocked' ? 'Customer blocked' : 'Customer unblocked',
    );
    if (ok) {
      this.note.set('');
      this.customer.reload();
    }
  }
}
