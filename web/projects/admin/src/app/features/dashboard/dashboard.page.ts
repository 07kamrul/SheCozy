import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { ApiFailure } from '@shecozy/core/api';
import { TakaPipe, formatTaka } from '@shecozy/core/format';
import { DashboardRange } from '../../core/admin.types';
import { AdminAuth } from '../../core/admin-auth';
import { DashboardApi } from '../../core/admin.services';
import { StatusBadgeComponent } from '../../shared/ui';
import { buildBars, formatKpi } from './dashboard.logic';

const RANGES: { value: DashboardRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

@Component({
  selector: 'sca-dashboard-page',
  imports: [RouterLink, DatePipe, TakaPipe, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="text-xl font-bold">Dashboard</h1>
        @if (auth.can('orders.write')) {
          <a routerLink="/orders/new" class="btn-primary py-1 text-xs">+ New Order (POS)</a>
        }
        @if (auth.can('products.write')) {
          <a routerLink="/products/new" class="btn-outline py-1 text-xs">+ New Product</a>
        }
        @if (auth.can('reports.read')) {
          <a routerLink="/reports" class="btn-outline py-1 text-xs">Reports &amp; P&amp;L</a>
        }
      </div>
      <div
        class="flex rounded-md border border-line bg-white p-0.5"
        role="group"
        aria-label="Date range"
      >
        @for (r of ranges; track r.value) {
          <button
            class="rounded px-3 py-1.5 text-sm font-semibold"
            [class]="range() === r.value ? 'bg-brand-500 text-white' : 'text-muted'"
            [attr.aria-pressed]="range() === r.value"
            (click)="range.set(r.value)"
          >
            {{ r.label }}
          </button>
        }
      </div>
    </div>

    @if (forbidden()) {
      <div class="card p-6 text-sm">
        Welcome! Use the menu to open the sections you have access to.
      </div>
    } @else if (summary.error()) {
      <div class="card p-6 text-sm text-red-600">
        Could not load the dashboard.
        <button class="underline" (click)="summary.reload()">Retry</button>
      </div>
    } @else if (!summary.hasValue()) {
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="skeleton h-24"></div>
        }
      </div>
    } @else {
      @let s = summary.value();
      <div class="mb-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        @for (a of alerts(); track a.label) {
          <a
            [routerLink]="a.link"
            [queryParams]="a.query"
            class="card p-3 transition hover:shadow-md"
            [class.border-amber-300]="a.count > 0"
          >
            <p class="text-2xl font-bold" [class.text-amber-600]="a.count > 0">{{ a.count }}</p>
            <p class="text-xs text-muted">{{ a.label }}</p>
          </a>
        }
      </div>

      <div class="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        @for (k of kpis(); track k.key) {
          <div class="card p-4">
            <p class="text-xs font-semibold uppercase tracking-wide text-muted">{{ k.label }}</p>
            <p class="mt-1 text-2xl font-bold">{{ k.value }}</p>
          </div>
        }
      </div>

      <div class="grid gap-4 lg:grid-cols-3">
        <section class="card p-4 lg:col-span-2">
          <h2 class="mb-3 font-bold">
            Revenue · {{ s.period.date_from | date: 'd MMM' }} –
            {{ s.period.date_to | date: 'd MMM' }}
          </h2>
          @if (bars().length) {
            <svg
              [attr.viewBox]="'0 0 ' + chartWidth + ' ' + chartHeight"
              class="h-56 w-full"
              role="img"
              aria-label="Revenue by day"
            >
              @for (b of bars(); track b.label) {
                <g>
                  <rect
                    [attr.x]="b.x"
                    [attr.y]="b.y"
                    [attr.width]="b.width"
                    [attr.height]="b.height"
                    rx="3"
                    class="fill-brand-400 hover:fill-brand-600"
                  >
                    <title>{{ b.label }}: {{ b.title }}</title>
                  </rect>
                  @if (b.showLabel) {
                    <text
                      [attr.x]="b.x + b.width / 2"
                      [attr.y]="chartHeight - 2"
                      text-anchor="middle"
                      class="fill-gray-400 text-[10px]"
                    >
                      {{ b.label }}
                    </text>
                  }
                </g>
              }
            </svg>
          } @else {
            <p class="py-10 text-center text-sm text-muted">No sales in this period yet.</p>
          }
        </section>

        <section class="card p-4">
          <h2 class="mb-3 font-bold">Orders by status</h2>
          <ul class="space-y-2">
            @for (row of statusRows(); track row.status) {
              <li class="flex items-center justify-between">
                <a routerLink="/orders" [queryParams]="{ status: row.status }"
                  ><sca-status [value]="row.status"
                /></a>
                <span class="font-semibold">{{ row.count }}</span>
              </li>
            } @empty {
              <li class="text-sm text-muted">No orders.</li>
            }
          </ul>
        </section>
      </div>

      <section class="card mt-4 overflow-x-auto">
        <h2 class="p-4 pb-2 font-bold">Top products</h2>
        <table class="w-full">
          <thead>
            <tr>
              <th class="th-sc">Product</th>
              <th class="th-sc text-right">Units</th>
              <th class="th-sc text-right">Revenue</th>
            </tr>
          </thead>
          <tbody>
            @for (p of s.top_products; track p.product_id) {
              <tr>
                <td class="td-sc">
                  <a [routerLink]="['/products', p.product_id]" class="hover:text-brand-600">{{
                    p.product_name
                  }}</a>
                </td>
                <td class="td-sc text-right">{{ p.units }}</td>
                <td class="td-sc text-right">{{ p.revenue | taka }}</td>
              </tr>
            } @empty {
              <tr>
                <td class="td-sc text-center text-muted" colspan="3">No sales yet.</td>
              </tr>
            }
          </tbody>
        </table>
      </section>
    }
  `,
})
export class DashboardPage {
  protected readonly auth = inject(AdminAuth);
  private readonly api = inject(DashboardApi);
  protected readonly ranges = RANGES;
  protected readonly range = signal<DashboardRange>('7d');
  protected readonly chartWidth = 640;
  protected readonly chartHeight = 220;

  protected readonly summary = rxResource({
    params: () => this.range(),
    stream: ({ params }) => this.api.summary(params),
  });
  protected readonly forbidden = computed(() => {
    const e = this.summary.error();
    return e instanceof ApiFailure && e.status === 403;
  });

  protected readonly kpis = computed(() =>
    this.summary.hasValue()
      ? Object.entries(this.summary.value().kpis).map(([key, kpi]) => formatKpi(key, kpi))
      : [],
  );

  protected readonly bars = computed(() =>
    this.summary.hasValue()
      ? buildBars(
          this.summary
            .value()
            .sales_series.map((p) => ({
              label: p.date.slice(5),
              value: Number(p.revenue),
              title: formatTaka(p.revenue),
            })),
          this.chartWidth,
          this.chartHeight,
        )
      : [],
  );

  protected readonly statusRows = computed(() =>
    this.summary.hasValue()
      ? Object.entries(this.summary.value().orders_by_status)
          .map(([status, count]) => ({ status, count }))
          .sort((a, b) => b.count - a.count)
      : [],
  );

  protected readonly alerts = computed(() => {
    if (!this.summary.hasValue()) return [];
    const a = this.summary.value().alerts;
    return [
      {
        label: 'To confirm',
        count: a.pending_confirmation,
        link: '/orders',
        query: { status: 'pending' },
      },
      {
        label: 'High-risk orders',
        count: a.high_risk_orders,
        link: '/orders',
        query: { high_risk: 'true' },
      },
      {
        label: 'Low stock',
        count: a.low_stock_count,
        link: '/inventory',
        query: { low_stock: 'true' },
      },
      {
        label: 'Pending returns',
        count: a.pending_returns,
        link: '/returns',
        query: { status: 'requested' },
      },
      { label: 'Reviews to moderate', count: a.reviews_to_moderate, link: '/reviews', query: {} },
      { label: 'Unanswered questions', count: a.unanswered_questions, link: '/questions', query: {} },
    ];
  });
}
