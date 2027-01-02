import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { OrdersApi, ShippingApi } from '../../core/admin.services';
import { AdminOrderRow } from '../../core/admin.types';
import { OrdersPage } from './orders.page';

const row = (code: string): AdminOrderRow =>
  ({
    code,
    status: 'pending',
    source: 'web',
    payment_method: 'cod',
    payment_status: 'unpaid',
    grand_total: '650.00',
    risk_score: 0,
    risk_reasons: [],
    created_at: '2026-01-05T00:00:00Z',
  }) as unknown as AdminOrderRow;

describe('OrdersPage', () => {
  const orders = { list: vi.fn(), bulkStatus: vi.fn() };
  const shipping = { bulkBook: vi.fn() };
  let fixture: ComponentFixture<OrdersPage>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    vi.clearAllMocks();
    orders.list.mockImplementation(() =>
      of({ items: [row('SC100001'), row('SC100002')], meta: { page: 1, limit: 20, total: 40 } }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OrdersApi, useValue: orders },
        { provide: ShippingApi, useValue: shipping },
        { provide: AdminAuth, useValue: { can: () => true } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(OrdersPage);
    await fixture.whenStable();
  });

  async function selectAll(): Promise<void> {
    const box = root().querySelector<HTMLInputElement>('input[aria-label="Select all"]')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }
  async function press(name: string): Promise<void> {
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.click();
    await fixture.whenStable();
  }
  const messages = (): string[] =>
    TestBed.inject(Toasts)
      .items()
      .map(({ text }) => text);

  it.each(['q', 'status', 'page', 'high_risk'])(
    'forgets the ticked orders when "%s" changes outside the filter form',
    async (filter) => {
      await selectAll();
      expect(root().textContent).toContain('2 selected');

      fixture.componentRef.setInput(filter, filter === 'high_risk' ? 'true' : '2');
      await fixture.whenStable();
      expect(root().textContent).not.toContain('selected');
    },
  );

  it('labels the cells so that each order reads as a card on a phone', () => {
    expect(root().querySelector('table')!.classList).toContain('table-cards');
    const cells = [...root().querySelector('tbody tr')!.querySelectorAll('td')];
    expect(cells.map((td) => td.getAttribute('data-label'))).toEqual([
      null,
      null,
      'Customer',
      'Items',
      'Total',
      'Payment',
      'Status',
      'Risk',
      'Courier',
    ]);
    // A label on a phone is the heading of that column on a desktop.
    const headings = [...root().querySelectorAll('thead th')].map((th) => th.textContent!.trim());
    expect(cells.map((td, i) => td.getAttribute('data-label') ?? headings[i])).toEqual(headings);
  });

  it('ticks every order from the words beside the box on a phone', async () => {
    const words = [...root().querySelectorAll<HTMLElement>('thead label span')].find(
      (span) => span.textContent === 'Select all',
    )!;
    words.click();
    await fixture.whenStable();
    expect(root().textContent).toContain('2 selected');
  });

  it('says that all orders were changed', async () => {
    orders.bulkStatus.mockReturnValue(of({ updated: ['SC100001', 'SC100002'], failed: {} }));
    await selectAll();
    await press('Confirm');

    expect(orders.bulkStatus).toHaveBeenCalledWith(['SC100001', 'SC100002'], 'confirmed');
    expect(messages()).toEqual(['2 order(s) updated']);
    expect(root().textContent).not.toContain('selected');
  });

  it('names every order that was not changed, and why, and keeps it ticked', async () => {
    orders.bulkStatus.mockReturnValue(
      of({ updated: ['SC100001'], failed: { SC100002: 'Cannot go from shipped to confirmed' } }),
    );
    await selectAll();
    await press('Confirm');

    expect(messages()).toEqual(['1 of 2 orders failed. The reasons are above the list.']);
    const problems = root().querySelector('[role=alert]')?.textContent;
    expect(problems).toContain('SC100002');
    expect(problems).toContain('Cannot go from shipped to confirmed');
    expect(root().textContent).toContain('1 selected');
  });

  it('names the orders whose courier could not be booked', async () => {
    shipping.bulkBook.mockReturnValue(
      of({ booked: [], failed: { SC100001: 'Courier is down', SC100002: 'Courier is down' } }),
    );
    await selectAll();
    await press('Book courier (Steadfast)');

    expect(messages()).toEqual(['2 of 2 orders failed. The reasons are above the list.']);
    expect(root().querySelectorAll('[role=alert] li')).toHaveLength(2);
  });
});
