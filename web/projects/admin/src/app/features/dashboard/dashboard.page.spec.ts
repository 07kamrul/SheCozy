import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AdminAuth } from '../../core/admin-auth';
import { DashboardApi } from '../../core/admin.services';
import { DashboardSummary } from '../../core/admin.types';
import { DashboardPage } from './dashboard.page';

/** The shape GET /admin/dashboard/summary returns. */
const SUMMARY: DashboardSummary = {
  range: '7d',
  period: { date_from: '2026-12-25', date_to: '2026-12-31' },
  kpis: {
    revenue: { value: '1990.00', previous: '720.00', change_pct: 176.4 },
    orders: { value: 4, previous: 1, change_pct: 300 },
    delivered_rate: { value: null, previous: null, change_pct: null },
  },
  sales_series: [],
  orders_by_status: {},
  top_products: [],
  alerts: {
    pending_confirmation: 0,
    low_stock_count: 0,
    pending_returns: 0,
    unanswered_questions: 0,
    reviews_to_moderate: 0,
    high_risk_orders: 0,
  },
};

describe('DashboardPage', () => {
  it('shows the number of each card, never a raw object', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdminAuth, useValue: { can: () => true } },
        { provide: DashboardApi, useValue: { summary: () => of(SUMMARY) } },
      ],
    });
    const fixture = TestBed.createComponent(DashboardPage);

    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toMatch(/Revenue\s*৳1,990/);
    expect(text).toMatch(/Orders\s*4/);
    expect(text).toMatch(/Delivered rate\s*—/);
    expect(text).not.toContain('[object Object]');
  });
});
