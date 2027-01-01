import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { ApiFailure } from '@shecozy/core/api';
import { TakaPipe, formatTaka } from '@shecozy/core/format';
import { DashboardRange } from '../../core/admin.types';
import { AdminAuth } from '../../core/admin-auth';
import { DashboardApi } from '../../core/admin.services';
import { IconComponent } from '../../shared/icon';
import { StatusBadgeComponent } from '../../shared/ui';
import { Bar, buildBars, formatKpi } from './dashboard.logic';

const RANGES: { value: DashboardRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

@Component({
  selector: 'sca-dashboard-page',
  imports: [RouterLink, DatePipe, TakaPipe, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-400">
          Operations Overview
        </p>
        <div class="mt-1 flex flex-wrap items-center gap-3">
          <h1 class="admin-display text-3xl">Dashboard</h1>
          @if (auth.can('orders.write')) {
            <a routerLink="/orders/new" class="btn-primary rounded-full py-1.5 text-xs">
              <sca-icon name="plus" [size]="14" />
              <span>New Order (POS)</span>
            </a>
          }
          @if (auth.can('products.write')) {
            <a routerLink="/products/new" class="btn-outline rounded-full py-1.5 text-xs">
              <sca-icon name="plus" [size]="14" />
              <span>New Product</span>
            </a>
          }
          @if (auth.can('reports.read')) {
            <a routerLink="/reports" class="btn-outline rounded-full py-1.5 text-xs text-plum">
              Reports &amp; P&amp;L
            </a>
          }
        </div>
      </div>

      <div
        class="inline-flex rounded-full border border-line/80 bg-white p-1 shadow-sm"
        role="group"
        aria-label="Date range"
      >
        @for (r of ranges; track r.value) {
          <button
            type="button"
            class="rounded-full px-4 py-1.5 text-xs font-semibold transition"
            [class]="
              range() === r.value
                ? 'bg-brand-500 text-white shadow-xs'
                : 'text-muted hover:text-plum'
            "
            [attr.aria-pressed]="range() === r.value"
            (click)="selectRange(r.value)"
          >
            {{ r.label }}
          </button>
        }
      </div>
    </div>

    @if (forbidden()) {
      <div class="card p-6 text-sm text-muted">
        Welcome! Use the menu on the left to open the sections you have access to.
      </div>
    } @else if (summary.error()) {
      <div class="card flex items-center justify-between gap-3 border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
        <span>Could not load the dashboard summary.</span>
        <button type="button" class="btn-outline py-1 text-xs" (click)="summary.reload()">
          Retry
        </button>
      </div>
    } @else if (!summary.hasValue()) {
      <div class="mb-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        @for (i of [1, 2, 3, 4, 5, 6]; track i) {
          <div class="skeleton h-20 rounded-card"></div>
        }
      </div>
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="skeleton h-28 rounded-card"></div>
        }
      </div>
    } @else {
      @let s = summary.value();

      <!-- Action-Needed Alert Strip -->
      <div class="mb-5 grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
        @for (a of alerts(); track a.label) {
          <a
            [routerLink]="a.link"
            [queryParams]="a.query"
            class="group flex flex-col justify-between rounded-card border p-3.5 transition hover:-translate-y-0.5 hover:shadow-md"
            [class]="
              a.count > 0
                ? 'border-amber-400/80 bg-warning-soft/85 text-[#92400e]'
                : 'border-line/80 bg-white text-ink hover:border-brand-300'
            "
          >
            <div class="flex items-start justify-between gap-2">
              <p class="text-2xl font-bold tabular-nums leading-none">{{ a.count }}</p>
              <sca-icon
                name="arrow-right"
                [size]="15"
                class="opacity-65 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
              />
            </div>
            <p class="mt-2.5 text-xs font-medium" [class]="a.count > 0 ? 'text-[#92400e]' : 'text-muted'">
              {{ a.label }}
            </p>
          </a>
        }
      </div>

      <!-- Row 1 KPIs (up to 4) -->
      <div class="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        @for (k of primaryKpis(); track k.key) {
          <div
            class="card relative overflow-hidden p-5 transition duration-200 hover:-translate-y-0.5 hover:border-brand-300/70 hover:shadow-md"
          >
            <div
              class="absolute inset-x-0 top-0 h-0.5 bg-linear-to-r from-brand-500 via-brand-400 to-champagne"
              aria-hidden="true"
            ></div>
            <p class="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              {{ k.label }}
            </p>
            <p class="mt-2.5 text-3xl font-bold tracking-tight text-plum tabular-nums">
              {{ k.value }}
            </p>
          </div>
        }
      </div>

      <!-- Row 2 KPIs (remaining metrics, e.g. Delivered rate, Refusal rate, Pending) -->
      @if (secondaryKpis().length) {
        <div class="mb-6 grid gap-4 sm:grid-cols-3">
          @for (k of secondaryKpis(); track k.key) {
            <div class="card p-5 transition hover:border-brand-300/70">
              <p class="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                {{ k.label }}
              </p>
              <p class="mt-2 text-2xl font-bold tracking-tight text-plum tabular-nums">
                {{ k.value }}
              </p>
            </div>
          }
        </div>
      }

      <!-- Revenue Bar Chart + Orders by Status -->
      <div class="grid gap-5 lg:grid-cols-3">
        <section class="card p-6 lg:col-span-2">
          <div class="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="admin-display text-lg">
                Revenue · {{ s.period.date_from | date: 'd MMM' }} –
                {{ s.period.date_to | date: 'd MMM' }}
              </h2>
            </div>
            <p class="text-xs font-medium text-muted">
              @if (hoveredBar(); as b) {
                <span
                  class="rounded-full border border-brand-200 bg-brand-50 px-3 py-1 font-semibold text-brand-500"
                >
                  {{ b.label }} · {{ b.title }}
                </span>
              } @else {
                <span>Hover a bar to inspect daily total</span>
              }
            </p>
          </div>
          @if (bars().length) {
            <svg
              [attr.viewBox]="'0 0 ' + chartWidth + ' ' + chartHeight"
              class="h-64 w-full"
              role="img"
              aria-label="Revenue by day"
              (mouseleave)="hoveredBar.set(null)"
            >
              <defs>
                <linearGradient id="revBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#7f1a39" />
                  <stop offset="100%" stop-color="#b24d69" />
                </linearGradient>
                <linearGradient id="revBarHover" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#591027" />
                  <stop offset="100%" stop-color="#7f1a39" />
                </linearGradient>
              </defs>
              @for (lineY of [40, 95, 150, 200]; track lineY) {
                <line
                  x1="0"
                  [attr.y1]="lineY"
                  [attr.x2]="chartWidth"
                  [attr.y2]="lineY"
                  stroke="#dcc0c3"
                  stroke-opacity="0.45"
                  stroke-dasharray="4 4"
                />
              }
              @for (b of bars(); track b.label) {
                <g (mouseenter)="hoveredBar.set(b)">
                  <rect
                    [attr.x]="b.x"
                    [attr.y]="b.y"
                    [attr.width]="b.width"
                    [attr.height]="b.height"
                    rx="6"
                    class="cursor-pointer transition-opacity"
                    [attr.fill]="
                      hoveredBar()?.label === b.label ? 'url(#revBarHover)' : 'url(#revBarGrad)'
                    "
                  >
                    <title>{{ b.label }}: {{ b.title }}</title>
                  </rect>
                  @if (b.showLabel) {
                    <text
                      [attr.x]="b.x + b.width / 2"
                      [attr.y]="chartHeight - 2"
                      text-anchor="middle"
                      class="fill-muted text-[10px] font-medium"
                    >
                      {{ b.label }}
                    </text>
                  }
                </g>
              }
            </svg>
          } @else {
            <p class="py-12 text-center text-sm text-muted">No sales in this period yet.</p>
          }
        </section>

        <section class="card p-6">
          <h2 class="admin-display mb-5 text-lg">Orders by status</h2>
          <ul class="space-y-3">
            @for (row of statusRows(); track row.status) {
              <li class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <a
                    routerLink="/orders"
                    [queryParams]="{ status: row.status }"
                    class="transition hover:opacity-80"
                  >
                    <sca-status [value]="row.status" />
                  </a>
                  <span class="text-sm font-bold tabular-nums text-plum">{{ row.count }}</span>
                </div>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-surface-container">
                  <div
                    class="h-full rounded-full bg-linear-to-r from-brand-500 to-brand-400"
                    [style.width.%]="statusShare(row.count)"
                  ></div>
                </div>
              </li>
            } @empty {
              <li class="py-4 text-center text-sm text-muted">No orders yet.</li>
            }
          </ul>
        </section>
      </div>

      <!-- Top Products Table -->
      <section class="card mt-5 overflow-hidden">
        <div class="flex items-center justify-between border-b border-line/60 px-5 py-4">
          <h2 class="text-base font-bold text-ink">Top products</h2>
          @if (auth.can('products.read')) {
            <a
              routerLink="/products"
              class="text-xs font-semibold text-brand-500 hover:underline"
            >
              View all products
            </a>
          }
        </div>
        <div class="overflow-x-auto">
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
                <tr class="transition hover:bg-surface-low/60">
                  <td class="td-sc font-medium">
                    <a
                      [routerLink]="['/products', p.product_id]"
                      class="text-ink hover:text-brand-500 hover:underline"
                    >
                      {{ p.product_name }}
                    </a>
                  </td>
                  <td class="td-sc text-right tabular-nums text-muted">{{ p.units }}</td>
                  <td class="td-sc text-right font-semibold tabular-nums">
                    {{ p.revenue | taka }}
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td class="td-sc py-10 text-center text-muted" colspan="3">No sales yet.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
})
export class DashboardPage {
  protected readonly auth = inject(AdminAuth);
  private readonly api = inject(DashboardApi);
  protected readonly ranges = RANGES;
  protected readonly range = signal<DashboardRange>('7d');
  protected readonly hoveredBar = signal<Bar | null>(null);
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
  protected readonly primaryKpis = computed(() => this.kpis().slice(0, 4));
  protected readonly secondaryKpis = computed(() => this.kpis().slice(4));

  protected readonly bars = computed(() =>
    this.summary.hasValue()
      ? buildBars(
          this.summary.value().sales_series.map((p) => ({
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
  private readonly statusTotal = computed(() =>
    this.statusRows().reduce((sum, row) => sum + row.count, 0),
  );
  protected statusShare(count: number): number {
    const total = this.statusTotal();
    return total > 0 ? Math.max(4, Math.round((count / total) * 100)) : 0;
  }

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
      {
        label: 'Unanswered questions',
        count: a.unanswered_questions,
        link: '/questions',
        query: {},
      },
    ];
  });

  protected selectRange(next: DashboardRange): void {
    this.hoveredBar.set(null);
    this.range.set(next);
  }
}
