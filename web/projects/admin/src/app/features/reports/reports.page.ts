import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { TakaPipe } from '@shecozy/core/format';
import { AdminAuth } from '../../core/admin-auth';
import { ReportsApi } from '../../core/admin.services';
import {
  CouponsReport,
  CouriersReport,
  CustomersReport,
  FinanceReport,
  InventoryReport,
  ProductsReport,
  SalesReport,
} from '../../core/admin.types';
import { saveBlob } from '../../shared/download';
import { IconComponent } from '../../shared/icon';
import { actionRunner } from '../../shared/ui';

type GroupBy = 'day' | 'week' | 'month';
export type ReportTab =
  | 'sales'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'couriers'
  | 'coupons'
  | 'finance';

const ALL_TABS: readonly { id: ReportTab; label: string; financeOnly?: boolean }[] = [
  { id: 'sales', label: 'Sales' },
  { id: 'products', label: 'Products' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'customers', label: 'Customers' },
  { id: 'couriers', label: 'Couriers' },
  { id: 'coupons', label: 'Coupons' },
  { id: 'finance', label: 'Finance (P&L)', financeOnly: true },
];

const DEFAULT_RANGE_DAYS = 30;
const DAY_MS = 86_400_000;
function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

@Component({
  selector: 'sca-reports-page',
  imports: [TakaPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-400">
          Intelligence &amp; P&amp;L
        </p>
        <h1 class="admin-display mt-0.5 text-3xl">Reports &amp; Analytics</h1>
        <p class="mt-1 text-sm text-muted">
          Track sales performance, payment mix, fulfillment, and Profit &amp; Loss.
        </p>
      </div>
      <div class="flex flex-wrap items-end gap-2.5">
        @if (tab() !== 'inventory') {
          <label class="block">
            <span class="label">From</span>
            <input
              class="input w-40"
              type="date"
              [value]="from()"
              (change)="from.set($any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">To</span>
            <input
              class="input w-40"
              type="date"
              [value]="to()"
              (change)="to.set($any($event.target).value)"
            />
          </label>
        }
        @if (tab() === 'sales') {
          <label class="block">
            <span class="label">Group by</span>
            <select class="input w-32" (change)="groupBy.set($any($event.target).value)">
              <option value="day" [selected]="groupBy() === 'day'">Day</option>
              <option value="week" [selected]="groupBy() === 'week'">Week</option>
              <option value="month" [selected]="groupBy() === 'month'">Month</option>
            </select>
          </label>
        }
        <button
          type="button"
          class="btn-outline py-2 text-xs text-ink sm:text-sm"
          [disabled]="busy()"
          (click)="exportCsv()"
        >
          <sca-icon name="download" [size]="15" />
          <span>{{ busy() ? 'Exporting…' : 'Export CSV' }}</span>
        </button>
      </div>
    </div>

    <!-- Stitch Underlined Tab Bar -->
    <div class="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line/80" role="tablist">
      @for (t of tabs(); track t.id) {
        <button
          type="button"
          role="tab"
          class="admin-tab px-4"
          [class.admin-tab-active]="tab() === t.id"
          [attr.aria-selected]="tab() === t.id"
          (click)="tab.set(t.id)"
        >
          {{ t.label }}
        </button>
      }
    </div>

    @switch (tab()) {
      @case ('sales') {
        @if (sales.error()) {
          <div class="card flex items-center justify-between border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
            <span>Could not load sales report.</span>
            <button type="button" class="btn-outline py-1 text-xs" (click)="sales.reload()">
              Retry
            </button>
          </div>
        } @else if (sales.value(); as r) {
          <div class="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">Orders</p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-ink">
                {{ r.totals.orders ?? 0 }}
              </p>
            </div>
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">Booked</p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-ink">
                {{ r.totals.booked_total ?? 0 | taka }}
              </p>
            </div>
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Delivered revenue
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-success">
                {{ r.totals.revenue ?? 0 | taka }}
              </p>
            </div>
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">Avg. order</p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-ink">
                {{ r.totals.aov ?? 0 | taka }}
              </p>
            </div>
          </div>

          <section class="card mb-5 overflow-hidden">
            <div class="flex items-center justify-between border-b border-line/60 px-5 py-4">
              <h2 class="text-base font-bold text-ink">Sales breakdown by period</h2>
              <span class="text-xs text-muted">{{ from() }} – {{ to() }}</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full">
                <thead>
                  <tr>
                    <th class="th-sc">Period</th>
                    <th class="th-sc text-right">Orders</th>
                    <th class="th-sc text-right">Booked</th>
                    <th class="th-sc text-right">Delivered</th>
                    <th class="th-sc text-right">Revenue</th>
                    <th class="th-sc text-right">Discounts</th>
                    <th class="th-sc text-right">Shipping</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of r.rows; track row.period) {
                    <tr class="transition hover:bg-surface-low/65">
                      <td class="td-sc font-medium text-ink">{{ row.period }}</td>
                      <td class="td-sc text-right tabular-nums">{{ row.orders ?? 0 }}</td>
                      <td class="td-sc text-right tabular-nums">
                        {{ row.booked_total ?? 0 | taka }}
                      </td>
                      <td class="td-sc text-right tabular-nums">{{ row.delivered_orders ?? 0 }}</td>
                      <td class="td-sc text-right font-bold tabular-nums">
                        {{ row.revenue ?? 0 | taka }}
                      </td>
                      <td class="td-sc text-right tabular-nums text-error">
                        {{ row.discounts ?? 0 | taka }}
                      </td>
                      <td class="td-sc text-right tabular-nums text-muted">
                        {{ row.shipping ?? 0 | taka }}
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td class="td-sc py-10 text-center text-muted" colspan="7">
                        No sales in this range.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>

          <div class="grid gap-5 md:grid-cols-2">
            <section class="card p-5">
              <h2 class="mb-4 text-base font-bold text-ink">Revenue by payment method</h2>
              <ul class="space-y-3.5 text-sm">
                @for (b of r.by_payment_method; track b.key) {
                  @let pct = sharePct(b.booked_total, r.totals.booked_total);
                  <li>
                    <div class="mb-1.5 flex items-center justify-between gap-2">
                      <span class="font-medium capitalize text-ink">
                        {{ b.key.replaceAll('_', ' ') }}
                      </span>
                      <span class="text-xs font-bold tabular-nums text-ink">
                        {{ b.booked_total | taka }}
                        <span class="font-normal text-muted">({{ pct }}%)</span>
                      </span>
                    </div>
                    <div class="h-2 overflow-hidden rounded-full bg-surface-container">
                      <div
                        class="h-full rounded-full bg-brand-500 transition-all"
                        [style.width.%]="pct"
                      ></div>
                    </div>
                  </li>
                } @empty {
                  <li class="py-4 text-center text-muted">—</li>
                }
              </ul>
            </section>

            <section class="card p-5">
              <h2 class="mb-4 text-base font-bold text-ink">Orders by channel</h2>
              <ul class="divide-y divide-line/60 text-sm">
                @for (b of r.by_source; track b.key) {
                  <li class="flex items-center justify-between py-2.5">
                    <span class="font-semibold capitalize text-ink">
                      {{ b.key.replaceAll('_', ' ') }}
                    </span>
                    <span class="tabular-nums text-muted">
                      <b class="text-ink">{{ b.orders }}</b> orders · {{ b.booked_total | taka }}
                    </span>
                  </li>
                } @empty {
                  <li class="py-4 text-center text-muted">—</li>
                }
              </ul>
            </section>
          </div>
        } @else {
          <div class="skeleton h-72 rounded-card"></div>
        }
      }

      @case ('products') {
        @if (products.value(); as r) {
          <div class="card overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full">
                <thead>
                  <tr>
                    <th class="th-sc">Product</th>
                    <th class="th-sc text-right">Units sold</th>
                    <th class="th-sc text-right">Booked sales</th>
                    <th class="th-sc text-right">Delivered revenue</th>
                    <th class="th-sc text-right">Returned</th>
                    <th class="th-sc text-right">Return %</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of r.rows; track row.product_id) {
                    <tr class="transition hover:bg-surface-low/65">
                      <td class="td-sc font-semibold text-ink">{{ row.product_name }}</td>
                      <td class="td-sc text-right tabular-nums">{{ row.units }}</td>
                      <td class="td-sc text-right tabular-nums">{{ row.booked_sales | taka }}</td>
                      <td class="td-sc text-right font-bold tabular-nums">
                        {{ row.revenue | taka }}
                      </td>
                      <td class="td-sc text-right tabular-nums text-muted">
                        {{ row.returned_units }}
                      </td>
                      <td class="td-sc text-right tabular-nums">
                        {{ row.return_rate !== null ? row.return_rate + '%' : '—' }}
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td class="td-sc py-10 text-center text-muted" colspan="6">
                        No product sales in this range.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        } @else if (products.error()) {
          <div class="card border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
            Could not load products report.
          </div>
        } @else {
          <div class="skeleton h-64 rounded-card"></div>
        }
      }

      @case ('inventory') {
        @if (inventory.value(); as r) {
          <div class="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">Active SKUs</p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">{{ r.totals.variants }}</p>
            </div>
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Units on hand
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">{{ r.totals.on_hand }}</p>
            </div>
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Stock value (cost)
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-brand-500">
                {{ r.totals.stock_value | taka }}
              </p>
            </div>
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">Low stock</p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-warning">
                {{ r.totals.low_stock }}
              </p>
            </div>
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Out of stock
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-error">
                {{ r.totals.out_of_stock }}
              </p>
            </div>
          </div>

          <div class="card overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full">
                <thead>
                  <tr>
                    <th class="th-sc">SKU</th>
                    <th class="th-sc">Product</th>
                    <th class="th-sc text-right">On hand</th>
                    <th class="th-sc text-right">Available</th>
                    <th class="th-sc text-right">Sold 30d</th>
                    <th class="th-sc text-right">Cover days</th>
                    <th class="th-sc text-right">Stock value</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of r.rows; track row.variant_id) {
                    <tr
                      class="transition hover:bg-surface-low/65"
                      [class.bg-warning-soft/35]="row.is_low_stock"
                    >
                      <td class="td-sc font-mono text-xs">{{ row.sku }}</td>
                      <td class="td-sc font-medium text-ink">{{ row.product_name }}</td>
                      <td class="td-sc text-right tabular-nums">{{ row.on_hand }}</td>
                      <td class="td-sc text-right font-bold tabular-nums">{{ row.available }}</td>
                      <td class="td-sc text-right tabular-nums text-muted">{{ row.sold_30d }}</td>
                      <td class="td-sc text-right tabular-nums">
                        {{ row.cover_days !== null ? row.cover_days + 'd' : '—' }}
                      </td>
                      <td class="td-sc text-right font-semibold tabular-nums">
                        {{ row.stock_value | taka }}
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td class="td-sc py-10 text-center text-muted" colspan="7">
                        No inventory rows.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        } @else if (inventory.error()) {
          <div class="card border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
            Could not load inventory report.
          </div>
        } @else {
          <div class="skeleton h-64 rounded-card"></div>
        }
      }

      @case ('customers') {
        @if (customers.value(); as r) {
          <div class="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Ordering customers
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">{{ r.customers }}</p>
            </div>
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">New</p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">{{ r.new_customers }}</p>
            </div>
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">Returning</p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-success">
                {{ r.returning_customers }}
              </p>
            </div>
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Repeat rate
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">
                {{ r.repeat_rate !== null ? r.repeat_rate + '%' : '—' }}
              </p>
            </div>
            <div class="card p-4">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                New accounts
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">{{ r.new_accounts }}</p>
            </div>
          </div>

          <section class="card overflow-hidden">
            <div class="border-b border-line/60 px-5 py-4">
              <h2 class="text-base font-bold text-ink">Top customers</h2>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full">
                <thead>
                  <tr>
                    <th class="th-sc">Name</th>
                    <th class="th-sc">Phone</th>
                    <th class="th-sc text-right">Orders</th>
                    <th class="th-sc text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of r.top_customers; track c.phone) {
                    <tr class="transition hover:bg-surface-low/65">
                      <td class="td-sc font-semibold text-ink">{{ c.name }}</td>
                      <td class="td-sc font-mono text-xs text-muted">{{ c.phone }}</td>
                      <td class="td-sc text-right tabular-nums">{{ c.orders }}</td>
                      <td class="td-sc text-right font-bold tabular-nums">{{ c.revenue | taka }}</td>
                    </tr>
                  } @empty {
                    <tr>
                      <td class="td-sc py-10 text-center text-muted" colspan="4">
                        No customer orders in this range.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        } @else if (customers.error()) {
          <div class="card border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
            Could not load customers report.
          </div>
        } @else {
          <div class="skeleton h-64 rounded-card"></div>
        }
      }

      @case ('couriers') {
        @if (couriers.value(); as r) {
          <div class="card overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full">
                <thead>
                  <tr>
                    <th class="th-sc">Courier</th>
                    <th class="th-sc text-right">Shipments</th>
                    <th class="th-sc text-right">Delivered</th>
                    <th class="th-sc text-right">Delivered %</th>
                    <th class="th-sc text-right">Returned</th>
                    <th class="th-sc text-right">Returned %</th>
                    <th class="th-sc text-right">Delivery charges</th>
                    <th class="th-sc text-right">COD fees</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of r.rows; track c.courier) {
                    <tr class="transition hover:bg-surface-low/65">
                      <td class="td-sc font-bold capitalize text-ink">{{ c.courier }}</td>
                      <td class="td-sc text-right tabular-nums">{{ c.shipments }}</td>
                      <td class="td-sc text-right font-semibold tabular-nums text-success">
                        {{ c.delivered }}
                      </td>
                      <td class="td-sc text-right tabular-nums">
                        {{ c.delivered_pct !== null ? c.delivered_pct + '%' : '—' }}
                      </td>
                      <td class="td-sc text-right font-semibold tabular-nums text-error">
                        {{ c.returned }}
                      </td>
                      <td class="td-sc text-right tabular-nums">
                        {{ c.returned_pct !== null ? c.returned_pct + '%' : '—' }}
                      </td>
                      <td class="td-sc text-right tabular-nums">{{ c.delivery_charges | taka }}</td>
                      <td class="td-sc text-right tabular-nums">{{ c.cod_fees | taka }}</td>
                    </tr>
                  } @empty {
                    <tr>
                      <td class="td-sc py-10 text-center text-muted" colspan="8">
                        No shipments in this range.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        } @else if (couriers.error()) {
          <div class="card border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
            Could not load couriers report.
          </div>
        } @else {
          <div class="skeleton h-64 rounded-card"></div>
        }
      }

      @case ('coupons') {
        @if (coupons.value(); as r) {
          <div class="mb-5 grid gap-4 sm:grid-cols-2">
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Total redemptions
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">{{ r.total_redemptions }}</p>
            </div>
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Total discount granted
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-brand-500">
                {{ r.total_discount | taka }}
              </p>
            </div>
          </div>

          <div class="card overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full">
                <thead>
                  <tr>
                    <th class="th-sc">Coupon code</th>
                    <th class="th-sc text-right">Redemptions</th>
                    <th class="th-sc text-right">Discount cost</th>
                    <th class="th-sc text-right">Order revenue</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of r.rows; track c.code) {
                    <tr class="transition hover:bg-surface-low/65">
                      <td class="td-sc font-mono font-bold text-brand-500">{{ c.code }}</td>
                      <td class="td-sc text-right tabular-nums">{{ c.redemptions }}</td>
                      <td class="td-sc text-right tabular-nums text-error">
                        {{ c.discount_total | taka }}
                      </td>
                      <td class="td-sc text-right font-bold tabular-nums">
                        {{ c.order_total | taka }}
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td class="td-sc py-10 text-center text-muted" colspan="4">
                        No coupon usage in this range.
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        } @else if (coupons.error()) {
          <div class="card border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
            Could not load coupons report.
          </div>
        } @else {
          <div class="skeleton h-64 rounded-card"></div>
        }
      }

      @case ('finance') {
        @if (finance.value(); as f) {
          <div class="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">Net sales</p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">{{ f.net_sales | taka }}</p>
            </div>
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Gross profit
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums">{{ f.gross_profit | taka }}</p>
            </div>
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Operating profit
              </p>
              <p
                class="mt-1.5 text-2xl font-bold tabular-nums"
                [class]="+f.operating_profit >= 0 ? 'text-success' : 'text-error'"
              >
                {{ f.operating_profit | taka }}
              </p>
            </div>
            <div class="card p-5">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                COD receivable
              </p>
              <p class="mt-1.5 text-2xl font-bold tabular-nums text-warning">
                {{ f.cod_receivable | taka }}
              </p>
            </div>
          </div>

          <div class="grid gap-5 md:grid-cols-2">
            <section class="card p-5">
              <h2 class="mb-3.5 text-base font-bold text-ink">Profit &amp; Loss Statement</h2>
              <dl class="divide-y divide-line/60 text-sm">
                <div class="flex justify-between py-2.5">
                  <dt class="text-muted">Gross sales</dt>
                  <dd class="tabular-nums">{{ f.gross_sales | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5 text-error">
                  <dt>Discounts</dt>
                  <dd class="tabular-nums">−{{ f.discounts | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5">
                  <dt class="text-muted">Shipping collected</dt>
                  <dd class="tabular-nums">{{ f.shipping_collected | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5 font-bold text-ink">
                  <dt>Net sales</dt>
                  <dd class="tabular-nums">{{ f.net_sales | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5 text-error">
                  <dt>COGS</dt>
                  <dd class="tabular-nums">−{{ f.cogs | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5 font-bold text-ink">
                  <dt>Gross profit</dt>
                  <dd class="tabular-nums">{{ f.gross_profit | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5 text-error">
                  <dt>Logistics cost</dt>
                  <dd class="tabular-nums">−{{ f.logistics_cost | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5 text-error">
                  <dt>Gateway fees</dt>
                  <dd class="tabular-nums">−{{ f.gateway_fees | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5 text-error">
                  <dt>Refunds</dt>
                  <dd class="tabular-nums">−{{ f.refunds | taka }}</dd>
                </div>
                <div class="flex justify-between py-2.5 text-error">
                  <dt>Operating expenses</dt>
                  <dd class="tabular-nums">−{{ f.expenses_total | taka }}</dd>
                </div>
                <div class="flex justify-between pt-3 text-base font-bold text-ink">
                  <dt>Operating profit</dt>
                  <dd class="tabular-nums">{{ f.operating_profit | taka }}</dd>
                </div>
              </dl>
            </section>

            <section class="card h-fit p-5">
              <h2 class="mb-3.5 text-base font-bold text-ink">Operating Expenses Breakdown</h2>
              <ul class="divide-y divide-line/60 text-sm">
                @for (e of f.expenses; track e.category) {
                  <li class="flex justify-between py-2.5">
                    <span class="capitalize text-ink">{{ e.category }}</span>
                    <span class="font-bold tabular-nums">{{ e.amount | taka }}</span>
                  </li>
                } @empty {
                  <li class="py-6 text-center text-muted">No recorded expenses in this period.</li>
                }
              </ul>
            </section>
          </div>
        } @else if (finance.error()) {
          <div class="card border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
            Could not load finance P&amp;L report.
          </div>
        } @else {
          <div class="skeleton h-64 rounded-card"></div>
        }
      }
    }
  `,
})
export class ReportsPage {
  private readonly api = inject(ReportsApi);
  private readonly auth = inject(AdminAuth);
  private readonly runner = actionRunner();

  protected readonly busy = this.runner.busy;
  protected readonly tab = signal<ReportTab>('sales');
  protected readonly from = signal(isoDate(new Date(Date.now() - DEFAULT_RANGE_DAYS * DAY_MS)));
  protected readonly to = signal(isoDate(new Date()));
  protected readonly groupBy = signal<GroupBy>('day');

  protected readonly tabs = computed(() =>
    ALL_TABS.filter((t) => !t.financeOnly || this.auth.can('reports.finance')),
  );

  protected readonly sales = rxResource<
    SalesReport,
    { from: string; to: string; groupBy: GroupBy } | undefined
  >({
    params: () =>
      this.tab() === 'sales'
        ? { from: this.from(), to: this.to(), groupBy: this.groupBy() }
        : undefined,
    stream: ({ params }) => this.api.sales(params!.from, params!.to, params!.groupBy),
  });
  protected readonly products = rxResource<
    ProductsReport,
    { from: string; to: string } | undefined
  >({
    params: () => (this.tab() === 'products' ? { from: this.from(), to: this.to() } : undefined),
    stream: ({ params }) => this.api.products(params!.from, params!.to),
  });
  protected readonly inventory = rxResource<InventoryReport, boolean | undefined>({
    params: () => (this.tab() === 'inventory' ? true : undefined),
    stream: () => this.api.inventory(),
  });
  protected readonly customers = rxResource<
    CustomersReport,
    { from: string; to: string } | undefined
  >({
    params: () => (this.tab() === 'customers' ? { from: this.from(), to: this.to() } : undefined),
    stream: ({ params }) => this.api.customers(params!.from, params!.to),
  });
  protected readonly couriers = rxResource<
    CouriersReport,
    { from: string; to: string } | undefined
  >({
    params: () => (this.tab() === 'couriers' ? { from: this.from(), to: this.to() } : undefined),
    stream: ({ params }) => this.api.couriers(params!.from, params!.to),
  });
  protected readonly coupons = rxResource<CouponsReport, { from: string; to: string } | undefined>({
    params: () => (this.tab() === 'coupons' ? { from: this.from(), to: this.to() } : undefined),
    stream: ({ params }) => this.api.coupons(params!.from, params!.to),
  });
  protected readonly finance = rxResource<FinanceReport, { from: string; to: string } | undefined>({
    params: () => (this.tab() === 'finance' ? { from: this.from(), to: this.to() } : undefined),
    stream: ({ params }) => this.api.finance(params!.from, params!.to),
  });

  protected sharePct(part: string | number | undefined, total: string | number | undefined): number {
    const t = Number(total) || 0;
    if (t <= 0) return 0;
    return Math.min(100, Math.round(((Number(part) || 0) / t) * 1000) / 10);
  }

  protected async exportCsv(): Promise<void> {
    const active = this.tab();
    await this.runner.run(async () => {
      const query =
        active === 'inventory'
          ? {}
          : {
              date_from: this.from(),
              date_to: this.to(),
              ...(active === 'sales' ? { group_by: this.groupBy() } : {}),
            };
      const file = await firstValueFrom(this.api.downloadCsv(active, query));
      const suffix = active === 'inventory' ? isoDate(new Date()) : `${this.from()}_${this.to()}`;
      saveBlob(file.blob, `${active}_${suffix}.csv`);
    });
  }
}
