import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { TakaPipe } from '@shecozy/core/format';
import { Toasts } from '@shecozy/core/toasts';
import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { OrdersApi, PAGE_SIZE, ShippingApi } from '../../core/admin.services';
import { BulkFailures } from '../../core/admin.types';
import { IconComponent } from '../../shared/icon';
import { RiskBadgeComponent, StatusBadgeComponent, actionRunner } from '../../shared/ui';
import { ORDER_STATUS_TABS } from './orders.logic';

type BulkAction = 'confirmed' | 'processing' | 'on_hold' | 'cancelled' | 'book';

@Component({
  selector: 'sca-orders-page',
  imports: [
    RouterLink,
    DatePipe,
    TakaPipe,
    PaginationComponent,
    StatusBadgeComponent,
    RiskBadgeComponent,
    IconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-400">Fulfillment</p>
        <div class="mt-0.5 flex flex-wrap items-center gap-3">
          <h1 class="admin-display text-3xl">Orders</h1>
          @if (canWrite()) {
            <a routerLink="/orders/new" class="btn-primary rounded-full py-1.5 text-xs sm:text-sm">
              <sca-icon name="plus" [size]="15" />
              <span>New order (POS)</span>
            </a>
          }
        </div>
      </div>
    </div>

    <!-- Stitch Filter Card -->
    <form class="filter-bar" (submit)="$event.preventDefault(); applySearch()">
      <input
        class="input min-w-48 flex-1 sm:max-w-xs"
        type="search"
        placeholder="Code, phone or name"
        aria-label="Search orders"
        [value]="draftQ()"
        (input)="draftQ.set($any($event.target).value)"
      />
      <select
        class="input w-full sm:w-36"
        aria-label="Order source"
        (change)="setFilter('source', $any($event.target).value || null)"
      >
        <option value="">All sources</option>
        @for (s of ['web', 'app', 'admin_phone', 'whatsapp', 'facebook']; track s) {
          <option [value]="s" [selected]="source() === s">{{ s.replaceAll('_', ' ') }}</option>
        }
      </select>
      <select
        class="input w-full sm:w-36"
        aria-label="Payment method"
        (change)="setFilter('payment_method', $any($event.target).value || null)"
      >
        <option value="">All payments</option>
        @for (m of ['cod', 'bkash', 'sslcommerz']; track m) {
          <option [value]="m" [selected]="payment_method() === m">{{ m.toUpperCase() }}</option>
        }
      </select>
      <input
        class="input w-full sm:w-36"
        type="date"
        aria-label="From date"
        [value]="date_from() ?? ''"
        (change)="setFilter('date_from', $any($event.target).value || null)"
      />
      <input
        class="input w-full sm:w-36"
        type="date"
        aria-label="To date"
        [value]="date_to() ?? ''"
        (change)="setFilter('date_to', $any($event.target).value || null)"
      />
      <label class="inline-flex cursor-pointer items-center gap-2 px-1 text-xs font-medium text-ink sm:text-sm">
        <input
          type="checkbox"
          class="h-4 w-4 rounded border-line accent-brand-500"
          [checked]="high_risk() === 'true'"
          (change)="setFilter('high_risk', $any($event.target).checked ? 'true' : null)"
        />
        <span>High risk only</span>
      </label>
      <button type="submit" class="btn-dark ml-auto px-5">Search</button>
    </form>

    <!-- Status Tabs -->
    <div class="mb-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line/80">
      @for (t of tabs; track t.value) {
        <button
          type="button"
          class="admin-tab"
          [class.admin-tab-active]="(status() ?? '') === t.value"
          (click)="setFilter('status', t.value || null)"
        >
          <span>{{ t.label }}</span>
          @if (statusCount(t.value); as count) {
            <span
              class="rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums"
              [class]="
                (status() ?? '') === t.value
                  ? 'bg-brand-100 text-brand-500'
                  : 'bg-surface-container text-muted'
              "
            >
              {{ count }}
            </span>
          }
        </button>
      }
    </div>

    <!-- Bulk Actions Toolbar -->
    @if (selected().size > 0 && canWrite()) {
      <div
        class="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm"
      >
        <span class="font-bold text-brand-500">{{ selected().size }} selected</span>
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" class="btn-outline py-1 text-xs" [disabled]="busy()" (click)="bulk('confirmed')">
            Confirm
          </button>
          <button type="button" class="btn-outline py-1 text-xs" [disabled]="busy()" (click)="bulk('processing')">
            Start packing
          </button>
          <button type="button" class="btn-outline py-1 text-xs" [disabled]="busy()" (click)="bulk('book')">
            Book courier (Steadfast)
          </button>
          <button type="button" class="btn-outline py-1 text-xs" [disabled]="busy()" (click)="bulk('on_hold')">
            Hold
          </button>
          <button
            type="button"
            class="btn-outline border-error/40 py-1 text-xs text-error hover:bg-error-soft/50"
            [disabled]="busy()"
            (click)="bulk('cancelled')"
          >
            Cancel
          </button>
        </div>
        <button
          type="button"
          class="ml-auto text-xs font-semibold text-muted underline hover:text-ink"
          (click)="selected.set(emptySet())"
        >
          Clear
        </button>
      </div>
    }

    @if (failures().length) {
      <div
        class="mb-4 rounded-card border border-error/30 bg-error-soft/40 px-4 py-3 text-sm text-[#93000a]"
        role="alert"
      >
        <div class="flex items-center justify-between gap-3">
          <p class="font-bold">These orders were not changed:</p>
          <button type="button" class="text-xs font-semibold underline" (click)="failures.set([])">
            Dismiss
          </button>
        </div>
        <ul class="mt-1.5 space-y-0.5">
          @for (f of failures(); track f[0]) {
            <li>
              <b>{{ f[0] }}</b> — {{ f[1] }}
            </li>
          }
        </ul>
      </div>
    }

    <!-- Orders Table -->
    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
        <table class="table-cards w-full">
          <thead>
            <tr>
              <th class="th-sc w-10">
                <label class="check-hit">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    class="h-4 w-4 rounded border-line accent-brand-500"
                    [checked]="allSelected()"
                    (change)="toggleAll($any($event.target).checked)"
                  />
                  <span class="md:hidden">Select all</span>
                </label>
              </th>
              <th class="th-sc">Order</th>
              <th class="th-sc">Customer</th>
              <th class="th-sc text-center">Items</th>
              <th class="th-sc text-right">Total</th>
              <th class="th-sc">Payment</th>
              <th class="th-sc">Status</th>
              <th class="th-sc text-center">Risk</th>
              <th class="th-sc">Courier</th>
            </tr>
          </thead>
          <tbody>
            @if (orders.isLoading() && !orders.hasValue()) {
              @for (i of [1, 2, 3, 4, 5]; track i) {
                <tr>
                  <td class="td-sc" colspan="9"><div class="skeleton h-8"></div></td>
                </tr>
              }
            }
            @for (o of orders.value()?.items ?? []; track o.code) {
              <tr
                class="transition hover:bg-surface-low/65"
                [class.bg-brand-50/40]="selected().has(o.code)"
              >
                <td class="td-sc">
                  <label class="check-hit">
                    <input
                      type="checkbox"
                      class="h-4 w-4 rounded border-line accent-brand-500"
                      [attr.aria-label]="'Select ' + o.code"
                      [checked]="selected().has(o.code)"
                      (change)="toggle(o.code)"
                    />
                  </label>
                </td>
                <td class="td-sc">
                  <a
                    [routerLink]="['/orders', o.code]"
                    class="font-bold text-brand-500 hover:underline"
                  >
                    {{ o.code }}
                  </a>
                  <p class="mt-0.5 text-xs text-muted">
                    {{ o.created_at | date: 'd MMM, h:mm a' }} · {{ o.source }}
                  </p>
                </td>
                <td class="td-sc" data-label="Customer">
                  <p class="font-semibold text-ink">{{ o.customer_name }}</p>
                  <p class="mt-0.5 font-mono text-xs text-muted">{{ o.phone }}</p>
                </td>
                <td class="td-sc text-center tabular-nums" data-label="Items">{{ o.item_count }}</td>
                <td class="td-sc text-right font-bold tabular-nums" data-label="Total">{{ o.grand_total | taka }}</td>
                <td class="td-sc" data-label="Payment">
                  <div class="flex flex-col items-start gap-1">
                    <span class="text-xs font-bold uppercase tracking-wide text-ink">
                      {{ o.payment_method }}
                    </span>
                    <sca-status [value]="o.payment_status" />
                  </div>
                </td>
                <td class="td-sc" data-label="Status"><sca-status [value]="o.status" /></td>
                <td class="td-sc text-center" data-label="Risk">
                  <sca-risk [score]="o.risk_score" />
                </td>
                <td class="td-sc capitalize text-muted" data-label="Courier">{{ o.courier ?? '—' }}</td>
              </tr>
            } @empty {
              @if (!orders.isLoading()) {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="9">
                    No orders match these filters.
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
        Could not load orders.
        <button type="button" class="underline" (click)="orders.reload()">Retry</button>
      </p>
    }
    @if (orders.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="pageNo()"
        [total]="orders.value().meta.total"
        [limit]="pageSize"
        (pageChange)="setFilter('page', $event > 1 ? $event + '' : null)"
      />
    }
  `,
})
export class OrdersPage {
  private readonly ordersApi = inject(OrdersApi);
  private readonly shipping = inject(ShippingApi);
  private readonly router = inject(Router);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  // Filters live in the URL so links from the dashboard and browser back work.
  readonly status = input<string | undefined>();
  readonly q = input<string | undefined>();
  readonly payment_method = input<string | undefined>();
  readonly source = input<string | undefined>();
  readonly date_from = input<string | undefined>();
  readonly date_to = input<string | undefined>();
  readonly high_risk = input<string | undefined>();
  readonly page = input<string | undefined>();

  protected readonly tabs = ORDER_STATUS_TABS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('orders.write'));
  protected readonly draftQ = linkedSignal(() => this.q() ?? '');
  protected readonly pageNo = computed(() => Math.max(1, Number(this.page()) || 1));
  private readonly filters = computed(() => ({
    status: this.status() || null,
    q: this.q() || null,
    payment_method: this.payment_method() || null,
    source: this.source() || null,
    date_from: this.date_from() || null,
    date_to: this.date_to() || null,
    high_risk: this.high_risk() === 'true' ? true : null,
    page: this.pageNo(),
  }));
  /** Only orders that are on the screen can be ticked, so other filters start with none. */
  protected readonly selected = linkedSignal<unknown, ReadonlySet<string>>({
    source: this.filters,
    computation: () => new Set(),
  });
  /** Orders the last bulk action could not change, with the server's reasons. */
  protected readonly failures = signal<readonly (readonly [string, string])[]>([]);

  protected readonly orders = rxResource({
    params: this.filters,
    stream: ({ params }) => this.ordersApi.list(params),
  });

  protected statusCount(tabStatus: string): number | null {
    const facets = this.orders.value()?.meta.facets as
      | { status_counts?: Record<string, number> }
      | undefined;
    const counts = facets?.status_counts;
    if (!counts) return null;
    if (!tabStatus) return Object.values(counts).reduce((sum, n) => sum + n, 0) || null;
    return counts[tabStatus] ?? null;
  }

  protected readonly allSelected = computed(() => {
    const rows = this.orders.value()?.items ?? [];
    return rows.length > 0 && rows.every((o) => this.selected().has(o.code));
  });

  protected emptySet(): ReadonlySet<string> {
    return new Set();
  }

  protected setFilter(key: string, value: string | null): void {
    const reset = key === 'page' ? {} : { page: null };
    void this.router.navigate([], {
      queryParams: { [key]: value, ...reset },
      queryParamsHandling: 'merge',
    });
  }

  protected applySearch(): void {
    this.setFilter('q', this.draftQ().trim() || null);
  }

  protected toggle(code: string): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  protected toggleAll(checked: boolean): void {
    this.selected.set(
      checked ? new Set((this.orders.value()?.items ?? []).map((o) => o.code)) : new Set(),
    );
  }

  protected async bulk(action: BulkAction): Promise<void> {
    const codes = [...this.selected()];
    if (action === 'cancelled' && !confirm(`Cancel ${codes.length} order(s)?`)) return;
    const filters = this.filters();
    this.failures.set([]);
    await this.runner.run(async () => {
      const { failed } =
        action === 'book'
          ? await firstValueFrom(this.shipping.bulkBook(codes, 'steadfast'))
          : await firstValueFrom(this.ordersApi.bulkStatus(codes, action));
      this.report(codes.length, failed);
      // After other filters were chosen, other orders are on the screen.
      if (this.filters() === filters) this.selected.set(new Set(Object.keys(failed)));
      this.orders.reload();
    });
  }

  private report(total: number, failed: BulkFailures): void {
    const failures = Object.entries(failed);
    this.failures.set(failures);
    if (failures.length) {
      this.toasts.error(
        `${failures.length} of ${total} orders failed. The reasons are above the list.`,
      );
    } else {
      this.toasts.success(`${total} order(s) updated`);
    }
  }
}
