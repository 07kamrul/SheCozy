import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { TakaPipe } from '@shecozy/core/format';
import { ReportsApi } from '../../core/admin.services';
import { SalesReport, SalesRow } from '../../core/admin.types';

type GroupBy = 'day' | 'week' | 'month';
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
      <h1 class="text-xl font-bold">Sales report</h1>
      <div class="flex flex-wrap items-end gap-2">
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
        <label
          ><span class="label">Group by</span>
          <select class="input" (change)="groupBy.set($any($event.target).value)">
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select></label
        >
        <button class="btn-outline" [disabled]="!report.hasValue()" (click)="download()">
          Export CSV
        </button>
      </div>
    </div>

    @if (report.error()) {
      <div class="card p-6 text-sm text-red-600">
        Could not load the report.
        <button class="underline" (click)="report.reload()">Retry</button>
      </div>
    } @else if (report.value(); as r) {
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
                  <span class="capitalize">{{ b.key }}</span
                  ><span>{{ b.orders }} · {{ b.booked_total | taka }}</span>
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
  `,
})
export class ReportsPage {
  private readonly api = inject(ReportsApi);
  protected readonly from = signal(isoDate(new Date(Date.now() - DEFAULT_RANGE_DAYS * DAY_MS)));
  protected readonly to = signal(isoDate(new Date()));
  protected readonly groupBy = signal<GroupBy>('day');

  protected readonly report = rxResource({
    params: () => ({ from: this.from(), to: this.to(), groupBy: this.groupBy() }),
    stream: ({ params }) => this.api.sales(params.from, params.to, params.groupBy),
  });

  protected download(): void {
    if (!this.report.hasValue()) return;
    const url = URL.createObjectURL(
      new Blob([salesCsv(this.report.value())], { type: 'text/csv' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales_${this.from()}_${this.to()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
