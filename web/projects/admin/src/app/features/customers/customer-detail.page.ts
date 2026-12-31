import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { TakaPipe } from '@shecozy/core/format';
import { AdminAuth } from '../../core/admin-auth';
import { CustomersApi } from '../../core/admin.services';
import { IconComponent } from '../../shared/icon';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

@Component({
  selector: 'sca-customer-detail-page',
  imports: [RouterLink, DatePipe, TakaPipe, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      routerLink="/customers"
      class="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-brand-500"
    >
      <sca-icon name="arrow-left" [size]="14" />
      <span>Customers</span>
    </a>

    @if (customer.error()) {
      <div class="card mt-4 flex items-center justify-between gap-3 border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
        <span>Could not load this customer.</span>
        <button type="button" class="btn-outline py-1 text-xs" (click)="customer.reload()">
          Retry
        </button>
      </div>
    } @else if (customer.value(); as c) {
      <div class="mt-2.5 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-2xl font-bold tracking-tight text-ink">
            {{ c.full_name || 'Unnamed customer' }}
          </h1>
          <sca-status [value]="c.status" />
        </div>
      </div>

      <div class="grid gap-5 lg:grid-cols-3">
        <section class="card space-y-2.5 p-5 text-sm">
          <h2 class="text-base font-bold text-ink">Contact</h2>
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono text-xs font-semibold text-ink">{{ c.phone ?? '—' }}</span>
            @if (c.is_phone_verified) {
              <span class="badge bg-success-soft text-[#166534]">Verified</span>
            }
          </div>
          <p class="text-xs text-ink sm:text-sm">{{ c.email ?? '—' }}</p>
          <div class="border-t border-line/60 pt-2.5 text-xs text-muted">
            <p>
              Joined {{ c.created_at | date: 'd MMM y' }} · Last login
              {{ c.last_login_at ? (c.last_login_at | date: 'd MMM y') : 'never' }}
            </p>
            <p class="mt-1">Marketing opt-in: {{ c.marketing_opt_in ? 'Yes' : 'No' }}</p>
          </div>
        </section>

        <section class="card grid grid-cols-2 gap-4 p-5">
          <div class="rounded-xl bg-surface-low/80 p-3.5 text-center">
            <p class="text-2xl font-bold tabular-nums text-ink">{{ c.orders_count ?? 0 }}</p>
            <p class="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Orders</p>
          </div>
          <div class="rounded-xl bg-surface-low/80 p-3.5 text-center">
            <p class="text-2xl font-bold tabular-nums text-ink">{{ c.total_spent ?? 0 | taka }}</p>
            <p class="mt-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Spent</p>
          </div>
          <div class="rounded-xl bg-success-soft/60 p-3.5 text-center">
            <p class="text-2xl font-bold tabular-nums text-[#166534]">
              {{ c.delivered_count ?? 0 }}
            </p>
            <p class="mt-1 text-[11px] font-semibold uppercase tracking-wider text-[#166534]">
              Delivered
            </p>
          </div>
          <div
            class="rounded-xl p-3.5 text-center"
            [class]="(c.refused_count ?? 0) > 0 ? 'bg-error-soft/60' : 'bg-surface-low/80'"
          >
            <p
              class="text-2xl font-bold tabular-nums"
              [class]="(c.refused_count ?? 0) > 0 ? 'text-[#93000a]' : 'text-ink'"
            >
              {{ c.refused_count ?? 0 }}
            </p>
            <p
              class="mt-1 text-[11px] font-semibold uppercase tracking-wider"
              [class]="(c.refused_count ?? 0) > 0 ? 'text-[#93000a]' : 'text-muted'"
            >
              Refused
            </p>
          </div>
        </section>

        @if (canWrite()) {
          <section class="card space-y-3 p-5">
            <h2 class="text-base font-bold text-ink">
              {{ c.status === 'blocked' ? 'Unblock customer' : 'Block customer' }}
            </h2>
            <textarea
              class="input min-h-20"
              placeholder="Internal note (reason)"
              maxlength="500"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
            ></textarea>
            @if (c.status === 'blocked') {
              <button
                type="button"
                class="btn-outline w-full"
                [disabled]="busy()"
                (click)="setStatus('active')"
              >
                Unblock account
              </button>
            } @else {
              <button
                type="button"
                class="btn-danger w-full"
                [disabled]="busy()"
                (click)="setStatus('blocked')"
              >
                Block — prevents login &amp; checkout
              </button>
            }
          </section>
        }
      </div>

      <section class="card mt-5 overflow-hidden">
        <div class="border-b border-line/60 px-5 py-4">
          <h2 class="text-base font-bold text-ink">Recent orders</h2>
        </div>
        <div class="overflow-x-auto">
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
                <tr class="transition hover:bg-surface-low/65">
                  <td class="td-sc">
                    <a
                      [routerLink]="['/orders', o.code]"
                      class="font-bold text-brand-500 hover:underline"
                    >
                      {{ o.code }}
                    </a>
                  </td>
                  <td class="td-sc text-muted">{{ o.created_at | date: 'd MMM y' }}</td>
                  <td class="td-sc"><sca-status [value]="o.status" /></td>
                  <td class="td-sc text-right font-semibold tabular-nums">
                    {{ o.grand_total | taka }}
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td class="td-sc py-10 text-center text-muted" colspan="4">No orders yet.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    } @else {
      <div class="skeleton mt-4 h-72 rounded-card"></div>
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
