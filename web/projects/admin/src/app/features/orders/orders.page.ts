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
import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { OrdersApi, PAGE_SIZE, ShippingApi } from '../../core/admin.services';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';
import { ORDER_STATUS_TABS, riskTone } from './orders.logic';

type BulkAction = 'confirmed' | 'processing' | 'on_hold' | 'cancelled' | 'book';

@Component({
  selector: 'sca-orders-page',
  imports: [RouterLink, DatePipe, TakaPipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <h1 class="text-xl font-bold">Orders</h1>
        @if (canWrite()) {
          <a routerLink="/orders/new" class="btn-primary py-1.5 text-sm">+ New order (POS)</a>
        }
      </div>
      <form class="flex flex-wrap items-center gap-2" (submit)="$event.preventDefault(); applySearch()">
        <input
          class="input w-48"
          type="search"
          placeholder="Code, phone or name"
          aria-label="Search orders"
          [value]="draftQ()"
          (input)="draftQ.set($any($event.target).value)"
        />
        <select
          class="input w-36"
          aria-label="Order source"
          (change)="setFilter('source', $any($event.target).value)"
        >
          <option value="">All sources</option>
          @for (s of ['web', 'app', 'admin_phone', 'whatsapp', 'facebook']; track s) {
            <option [value]="s" [selected]="source() === s">{{ s.replaceAll('_', ' ') }}</option>
          }
        </select>
        <select
          class="input w-36"
          aria-label="Payment method"
          (change)="setFilter('payment_method', $any($event.target).value)"
        >
          <option value="">All payments</option>
          @for (m of ['cod', 'bkash', 'sslcommerz']; track m) {
            <option [value]="m" [selected]="payment_method() === m">{{ m.toUpperCase() }}</option>
          }
        </select>
        <input
          class="input w-36"
          type="date"
          aria-label="From date"
          [value]="date_from() ?? ''"
          (change)="setFilter('date_from', $any($event.target).value || null)"
        />
        <input
          class="input w-36"
          type="date"
          aria-label="To date"
          [value]="date_to() ?? ''"
          (change)="setFilter('date_to', $any($event.target).value || null)"
        />
        <label class="flex items-center gap-1 text-sm"
          ><input
            type="checkbox"
            class="accent-brand-500"
            [checked]="high_risk() === 'true'"
            (change)="setFilter('high_risk', $any($event.target).checked ? 'true' : null)"
          />
          High risk</label
        >
        <button class="btn-dark">Search</button>
      </form>
    </div>

    <div class="mb-3 flex gap-1 overflow-x-auto border-b border-line">
      @for (t of tabs; track t.value) {
        <button
          class="-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold"
          [class]="
            (status() ?? '') === t.value
              ? 'border-brand-500 text-brand-600'
              : 'border-transparent text-muted hover:text-ink'
          "
          (click)="setFilter('status', t.value || null)"
        >
          <span>{{ t.label }}</span>
          @if (statusCount(t.value); as count) {
            <span class="rounded-full bg-gray-100 px-1.5 py-0.5 text-[11px] text-ink">{{ count }}</span>
          }
        </button>
      }
    </div>

    @if (selected().size > 0 && canWrite()) {
      <div class="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 p-2 text-sm">
        <b>{{ selected().size }} selected</b>
        <button class="btn-outline py-1" [disabled]="busy()" (click)="bulk('confirmed')">
          Confirm
        </button>
        <button class="btn-outline py-1" [disabled]="busy()" (click)="bulk('processing')">
          Start packing
        </button>
        <button class="btn-outline py-1" [disabled]="busy()" (click)="bulk('book')">
          Book courier (Steadfast)
        </button>
        <button class="btn-outline py-1" [disabled]="busy()" (click)="bulk('on_hold')">Hold</button>
        <button
          class="btn-outline border-red-300 py-1 text-red-600"
          [disabled]="busy()"
          (click)="bulk('cancelled')"
        >
          Cancel
        </button>
        <button class="ml-auto text-muted underline" (click)="selected.set(emptySet())">
          Clear
        </button>
      </div>
    }

    <div class="card overflow-x-auto">
      <table class="w-full">
        <thead>
          <tr>
            <th class="th-sc w-8">
              <input
                type="checkbox"
                aria-label="Select all"
                class="accent-brand-500"
                [checked]="allSelected()"
                (change)="toggleAll($any($event.target).checked)"
              />
            </th>
            <th class="th-sc">Order</th>
            <th class="th-sc">Customer</th>
            <th class="th-sc">Items</th>
            <th class="th-sc text-right">Total</th>
            <th class="th-sc">Payment</th>
            <th class="th-sc">Status</th>
            <th class="th-sc">Risk</th>
            <th class="th-sc">Courier</th>
          </tr>
        </thead>
        <tbody>
          @if (orders.isLoading() && !orders.hasValue()) {
            @for (i of [1, 2, 3, 4, 5]; track i) {
              <tr>
                <td class="td-sc" colspan="9"><div class="skeleton h-5"></div></td>
              </tr>
            }
          }
          @for (o of orders.value()?.items ?? []; track o.code) {
            <tr class="hover:bg-gray-50">
              <td class="td-sc">
                <input
                  type="checkbox"
                  class="accent-brand-500"
                  [attr.aria-label]="'Select ' + o.code"
                  [checked]="selected().has(o.code)"
                  (change)="toggle(o.code)"
                />
              </td>
              <td class="td-sc">
                <a
                  [routerLink]="['/orders', o.code]"
                  class="font-semibold text-brand-600 hover:underline"
                  >{{ o.code }}</a
                >
                <p class="text-xs text-muted">
                  {{ o.created_at | date: 'd MMM, h:mm a' }} · {{ o.source }}
                </p>
              </td>
              <td class="td-sc">
                {{ o.customer_name }}
                <p class="text-xs text-muted">{{ o.phone }}</p>
              </td>
              <td class="td-sc">{{ o.item_count }}</td>
              <td class="td-sc text-right font-semibold">{{ o.grand_total | taka }}</td>
              <td class="td-sc">
                <span class="uppercase">{{ o.payment_method }}</span
                ><br /><sca-status [value]="o.payment_status" />
              </td>
              <td class="td-sc"><sca-status [value]="o.status" /></td>
              <td class="td-sc">
                <span class="badge" [class]="tone(o.risk_score)">{{ o.risk_score }}</span>
              </td>
              <td class="td-sc capitalize">{{ o.courier ?? '—' }}</td>
            </tr>
          } @empty {
            @if (!orders.isLoading()) {
              <tr>
                <td class="td-sc py-8 text-center text-muted" colspan="9">
                  No orders match these filters.
                </td>
              </tr>
            }
          }
        </tbody>
      </table>
    </div>
    @if (orders.error()) {
      <p class="field-error mt-2">
        Could not load orders. <button class="underline" (click)="orders.reload()">Retry</button>
      </p>
    }
    @if (orders.hasValue()) {
      <sc-pagination
        class="mt-4 block"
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
  protected readonly selected = signal<ReadonlySet<string>>(new Set());

  protected readonly orders = rxResource({
    params: () => ({
      status: this.status() || null,
      q: this.q() || null,
      payment_method: this.payment_method() || null,
      source: this.source() || null,
      date_from: this.date_from() || null,
      date_to: this.date_to() || null,
      high_risk: this.high_risk() === 'true' ? true : null,
      page: this.pageNo(),
    }),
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

  protected tone(score: number): string {
    return riskTone(score);
  }

  protected setFilter(key: string, value: string | null): void {
    this.selected.set(new Set());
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
    const ok = await this.runner.run(
      () =>
        firstValueFrom(
          action === 'book'
            ? this.shipping.bulkBook(codes, 'steadfast')
            : this.ordersApi.bulkStatus(codes, action),
        ),
      'Bulk action applied',
    );
    if (ok) {
      this.selected.set(new Set());
      this.orders.reload();
    }
  }
}
