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
  SalesRow,
} from '../../core/admin.types';
import { saveBlob } from '../../shared/download';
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
const CSV_COLUMNS: readonly (keyof SalesRow)[] = [
  'period',
  'orders',
  'booked_total',
  'revenue',
  'delivered_orders',
  'discounts',
  'shipping',
  'aov',
];

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** CSV for the sales rows; every cell quoted. */
export function salesCsv(report: SalesReport): string {
  const rows = report.rows.map((r) =>
    CSV_COLUMNS.map((c) => `"${String(r[c] ?? '').replaceAll('"', '""')}"`).join(','),
  );
  return [CSV_COLUMNS.join(','), ...rows].join('\n');
}

@Component({
  selector: 'sca-reports-page',
  imports: [TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <h1 class="text-xl font-bold">Reports &amp; Analytics</h1>
      <div class="flex flex-wrap items-end gap-2">
        @if (tab() !== 'inventory') {
          <label
            ><span class="label">From</span
            ><input
              class="input"
              type="date"
              [value]="from()"
              (change)="from.set($any($event.target).value)"
          /></label>
          <label
            ><span class="label">To</span
            ><input
              class="input"
              type="date"
              [value]="to()"
              (change)="to.set($any($event.target).value)"
          /></label>
        }
        @if (tab() === 'sales') {
          <label
            ><span class="label">Group by</span>
            <select class="input" (change)="groupBy.set($any($event.target).value)">
              <option value="day" [selected]="groupBy() === 'day'">Day</option>
              <option value="week" [selected]="groupBy() === 'week'">Week</option>
              <option value="month" [selected]="groupBy() === 'month'">Month</option>
            </select></label
          >
        }
        <button class="btn-outline" [disabled]="busy()" (click)="exportCsv()">
          {{ busy() ? 'Exporting…' : 'Export CSV' }}
        </button>
      </div>
    </div>

    <div class="mb-5 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
      @for (t of tabs(); track t.id) {
        <button
          role="tab"
          class="-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-semibold"
          [class]="
            tab() === t.id
              ? 'border-brand-500 text-brand-600'
              : 'border-transparent text-muted hover:text-ink'
          "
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
          <div class="card p-6 text-sm text-red-600">
            Could not load sales report.
            <button class="underline" (click)="sales.reload()">Retry</button>
          </div>
        } @else if (sales.value(); as r) {
          <div class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div class="card p-4">
              <p class="text-xs text-muted">Orders</p>
              <p class="text-2xl font-bold">{{ r.totals.orders ?? 0 }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Booked</p>
              <p class="text-2xl font-bold">{{ r.totals.booked_total ?? 0 | taka }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Delivered revenue</p>
              <p class="text-2xl font-bold text-green-700">{{ r.totals.revenue ?? 0 | taka }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Avg. order</p>
              <p class="text-2xl font-bold">{{ r.totals.aov ?? 0 | taka }}</p>
            </div>
          </div>
          <div class="card mb-4 overflow-x-auto">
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
                  <tr>
                    <td class="td-sc">{{ row.period }}</td>
                    <td class="td-sc text-right">{{ row.orders ?? 0 }}</td>
                    <td class="td-sc text-right">{{ row.booked_total ?? 0 | taka }}</td>
                    <td class="td-sc text-right">{{ row.delivered_orders ?? 0 }}</td>
                    <td class="td-sc text-right">{{ row.revenue ?? 0 | taka }}</td>
                    <td class="td-sc text-right">{{ row.discounts ?? 0 | taka }}</td>
                    <td class="td-sc text-right">{{ row.shipping ?? 0 | taka }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td class="td-sc py-6 text-center text-muted" colspan="7">
                      No sales in this range.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="grid gap-4 md:grid-cols-2">
            @for (
              block of [
                { title: 'By payment method', rows: r.by_payment_method },
                { title: 'By source', rows: r.by_source },
              ];
              track block.title
            ) {
              <section class="card p-4">
                <h2 class="mb-2 font-bold">{{ block.title }}</h2>
                <ul class="divide-y divide-line text-sm">
                  @for (b of block.rows; track b.key) {
                    <li class="flex justify-between py-1.5">
                      <span class="capitalize">{{ b.key.replaceAll('_', ' ') }}</span>
                      <span>{{ b.orders }} · {{ b.booked_total | taka }}</span>
                    </li>
                  } @empty {
                    <li class="py-2 text-muted">—</li>
                  }
                </ul>
              </section>
            }
          </div>
        } @else {
          <div class="skeleton h-64"></div>
        }
      }

      @case ('products') {
        @if (products.value(); as r) {
          <div class="card overflow-x-auto">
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
                  <tr>
                    <td class="td-sc font-medium">{{ row.product_name }}</td>
                    <td class="td-sc text-right">{{ row.units }}</td>
                    <td class="td-sc text-right">{{ row.booked_sales | taka }}</td>
                    <td class="td-sc text-right font-semibold">{{ row.revenue | taka }}</td>
                    <td class="td-sc text-right">{{ row.returned_units }}</td>
                    <td class="td-sc text-right">
                      {{ row.return_rate !== null ? row.return_rate + '%' : '—' }}
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td class="td-sc py-6 text-center text-muted" colspan="6">
                      No product sales in this range.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else if (products.error()) {
          <div class="card p-6 text-sm text-red-600">Could not load products report.</div>
        } @else {
          <div class="skeleton h-64"></div>
        }
      }

      @case ('inventory') {
        @if (inventory.value(); as r) {
          <div class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div class="card p-4">
              <p class="text-xs text-muted">Active SKUs</p>
              <p class="text-2xl font-bold">{{ r.totals.variants }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Units on hand</p>
              <p class="text-2xl font-bold">{{ r.totals.on_hand }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Stock value (cost)</p>
              <p class="text-2xl font-bold text-brand-600">{{ r.totals.stock_value | taka }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Low stock</p>
              <p class="text-2xl font-bold text-amber-600">{{ r.totals.low_stock }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Out of stock</p>
              <p class="text-2xl font-bold text-red-600">{{ r.totals.out_of_stock }}</p>
            </div>
          </div>
          <div class="card overflow-x-auto">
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
                  <tr [class.bg-amber-50/60]="row.is_low_stock">
                    <td class="td-sc font-mono text-xs">{{ row.sku }}</td>
                    <td class="td-sc">{{ row.product_name }}</td>
                    <td class="td-sc text-right">{{ row.on_hand }}</td>
                    <td class="td-sc text-right font-semibold">{{ row.available }}</td>
                    <td class="td-sc text-right">{{ row.sold_30d }}</td>
                    <td class="td-sc text-right">
                      {{ row.cover_days !== null ? row.cover_days + 'd' : '—' }}
                    </td>
                    <td class="td-sc text-right">{{ row.stock_value | taka }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td class="td-sc py-6 text-center text-muted" colspan="7">No inventory rows.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else if (inventory.error()) {
          <div class="card p-6 text-sm text-red-600">Could not load inventory report.</div>
        } @else {
          <div class="skeleton h-64"></div>
        }
      }

      @case ('customers') {
        @if (customers.value(); as r) {
          <div class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div class="card p-4">
              <p class="text-xs text-muted">Ordering customers</p>
              <p class="text-2xl font-bold">{{ r.customers }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">New</p>
              <p class="text-2xl font-bold">{{ r.new_customers }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Returning</p>
              <p class="text-2xl font-bold text-green-700">{{ r.returning_customers }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Repeat rate</p>
              <p class="text-2xl font-bold">
                {{ r.repeat_rate !== null ? r.repeat_rate + '%' : '—' }}
              </p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">New accounts</p>
              <p class="text-2xl font-bold">{{ r.new_accounts }}</p>
            </div>
          </div>
          <div class="card overflow-x-auto">
            <h2 class="p-4 pb-2 font-bold">Top customers</h2>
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
                  <tr>
                    <td class="td-sc font-medium">{{ c.name }}</td>
                    <td class="td-sc font-mono text-xs">{{ c.phone }}</td>
                    <td class="td-sc text-right">{{ c.orders }}</td>
                    <td class="td-sc text-right font-semibold">{{ c.revenue | taka }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td class="td-sc py-6 text-center text-muted" colspan="4">
                      No customer orders in this range.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else if (customers.error()) {
          <div class="card p-6 text-sm text-red-600">Could not load customers report.</div>
        } @else {
          <div class="skeleton h-64"></div>
        }
      }

      @case ('couriers') {
        @if (couriers.value(); as r) {
          <div class="card overflow-x-auto">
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
                  <tr>
                    <td class="td-sc font-semibold capitalize">{{ c.courier }}</td>
                    <td class="td-sc text-right">{{ c.shipments }}</td>
                    <td class="td-sc text-right text-green-700">{{ c.delivered }}</td>
                    <td class="td-sc text-right">
                      {{ c.delivered_pct !== null ? c.delivered_pct + '%' : '—' }}
                    </td>
                    <td class="td-sc text-right text-red-600">{{ c.returned }}</td>
                    <td class="td-sc text-right">
                      {{ c.returned_pct !== null ? c.returned_pct + '%' : '—' }}
                    </td>
                    <td class="td-sc text-right">{{ c.delivery_charges | taka }}</td>
                    <td class="td-sc text-right">{{ c.cod_fees | taka }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td class="td-sc py-6 text-center text-muted" colspan="8">
                      No shipments in this range.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else if (couriers.error()) {
          <div class="card p-6 text-sm text-red-600">Could not load couriers report.</div>
        } @else {
          <div class="skeleton h-64"></div>
        }
      }

      @case ('coupons') {
        @if (coupons.value(); as r) {
          <div class="mb-4 grid gap-3 sm:grid-cols-2">
            <div class="card p-4">
              <p class="text-xs text-muted">Total redemptions</p>
              <p class="text-2xl font-bold">{{ r.total_redemptions }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Total discount granted</p>
              <p class="text-2xl font-bold text-brand-600">{{ r.total_discount | taka }}</p>
            </div>
          </div>
          <div class="card overflow-x-auto">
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
                  <tr>
                    <td class="td-sc font-mono font-semibold">{{ c.code }}</td>
                    <td class="td-sc text-right">{{ c.redemptions }}</td>
                    <td class="td-sc text-right text-red-600">{{ c.discount_total | taka }}</td>
                    <td class="td-sc text-right font-semibold">{{ c.order_total | taka }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td class="td-sc py-6 text-center text-muted" colspan="4">
                      No coupon usage in this range.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else if (coupons.error()) {
          <div class="card p-6 text-sm text-red-600">Could not load coupons report.</div>
        } @else {
          <div class="skeleton h-64"></div>
        }
      }

      @case ('finance') {
        @if (finance.value(); as f) {
          <div class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div class="card p-4">
              <p class="text-xs text-muted">Net sales</p>
              <p class="text-2xl font-bold">{{ f.net_sales | taka }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Gross profit</p>
              <p class="text-2xl font-bold">{{ f.gross_profit | taka }}</p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">Operating profit</p>
              <p
                class="text-2xl font-bold"
                [class]="+f.operating_profit >= 0 ? 'text-green-700' : 'text-red-600'"
              >
                {{ f.operating_profit | taka }}
              </p>
            </div>
            <div class="card p-4">
              <p class="text-xs text-muted">COD receivable</p>
              <p class="text-2xl font-bold text-amber-600">{{ f.cod_receivable | taka }}</p>
            </div>
          </div>

          <div class="grid gap-4 md:grid-cols-2">
            <section class="card p-4">
              <h2 class="mb-3 font-bold">Profit &amp; Loss Statement</h2>
              <dl class="divide-y divide-line text-sm">
                <div class="flex justify-between py-2"><dt>Gross sales</dt><dd>{{ f.gross_sales | taka }}</dd></div>
                <div class="flex justify-between py-2 text-red-600"><dt>Discounts</dt><dd>−{{ f.discounts | taka }}</dd></div>
                <div class="flex justify-between py-2"><dt>Shipping collected</dt><dd>{{ f.shipping_collected | taka }}</dd></div>
                <div class="flex justify-between py-2 font-bold"><dt>Net sales</dt><dd>{{ f.net_sales | taka }}</dd></div>
                <div class="flex justify-between py-2 text-red-600"><dt>COGS</dt><dd>−{{ f.cogs | taka }}</dd></div>
                <div class="flex justify-between py-2 font-bold"><dt>Gross profit</dt><dd>{{ f.gross_profit | taka }}</dd></div>
                <div class="flex justify-between py-2 text-red-600"><dt>Logistics cost</dt><dd>−{{ f.logistics_cost | taka }}</dd></div>
                <div class="flex justify-between py-2 text-red-600"><dt>Gateway fees</dt><dd>−{{ f.gateway_fees | taka }}</dd></div>
                <div class="flex justify-between py-2 text-red-600"><dt>Refunds</dt><dd>−{{ f.refunds | taka }}</dd></div>
                <div class="flex justify-between py-2 text-red-600"><dt>Operating expenses</dt><dd>−{{ f.expenses_total | taka }}</dd></div>
                <div class="flex justify-between py-2 text-base font-bold"><dt>Operating profit</dt><dd>{{ f.operating_profit | taka }}</dd></div>
              </dl>
            </section>
            <section class="card p-4">
              <h2 class="mb-3 font-bold">Operating Expenses Breakdown</h2>
              <ul class="divide-y divide-line text-sm">
                @for (e of f.expenses; track e.category) {
                  <li class="flex justify-between py-2">
                    <span class="capitalize">{{ e.category }}</span>
                    <span class="font-semibold">{{ e.amount | taka }}</span>
                  </li>
                } @empty {
                  <li class="py-4 text-muted">No recorded expenses in this period.</li>
                }
              </ul>
            </section>
          </div>
        } @else if (finance.error()) {
          <div class="card p-6 text-sm text-red-600">Could not load finance P&amp;L report.</div>
        } @else {
          <div class="skeleton h-64"></div>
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

  protected readonly sales = rxResource<SalesReport, { from: string; to: string; groupBy: GroupBy } | undefined>({
    params: () => (this.tab() === 'sales' ? { from: this.from(), to: this.to(), groupBy: this.groupBy() } : undefined),
    stream: ({ params }) => this.api.sales(params!.from, params!.to, params!.groupBy),
  });
  protected readonly products = rxResource<ProductsReport, { from: string; to: string } | undefined>({
    params: () => (this.tab() === 'products' ? { from: this.from(), to: this.to() } : undefined),
    stream: ({ params }) => this.api.products(params!.from, params!.to),
  });
  protected readonly inventory = rxResource<InventoryReport, boolean | undefined>({
    params: () => (this.tab() === 'inventory' ? true : undefined),
    stream: () => this.api.inventory(),
  });
  protected readonly customers = rxResource<CustomersReport, { from: string; to: string } | undefined>({
    params: () => (this.tab() === 'customers' ? { from: this.from(), to: this.to() } : undefined),
    stream: ({ params }) => this.api.customers(params!.from, params!.to),
  });
  protected readonly couriers = rxResource<CouriersReport, { from: string; to: string } | undefined>({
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
      saveBlob(file.blob, `${active}_${this.from()}_${this.to()}.csv`);
    });
  }
}
