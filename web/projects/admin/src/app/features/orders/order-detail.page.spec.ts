import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminAuth } from '../../core/admin-auth';
import { OrdersApi } from '../../core/admin.services';
import { AdminOrder } from '../../core/admin.types';
import { OrderDetailPage } from './order-detail.page';

const order = (code: string, changes: Partial<AdminOrder> = {}): AdminOrder =>
  ({
    code,
    status: 'pending',
    payment_method: 'cod',
    payment_status: 'unpaid',
    customer_name: `Customer of ${code}`,
    phone: '+8801712345678',
    address_line: 'House 4, Road 7',
    address_text: 'House 4, Road 7, Dhaka',
    subtotal: '650.00',
    discount_total: '0.00',
    shipping_fee: '70.00',
    grand_total: '720.00',
    risk_score: 0,
    risk_reasons: [],
    items: [],
    shipments: [],
    payments: [],
    history: [],
    created_at: '2026-01-05T00:00:00Z',
    ...changes,
  }) as unknown as AdminOrder;

describe('OrderDetailPage', () => {
  const api = {
    get: vi.fn((code: string) => of(order(code))),
    customerHistory: vi.fn(() => of({})),
    transition: vi.fn(),
    addPayment: vi.fn(),
  };
  let fixture: ComponentFixture<OrderDetailPage>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OrdersApi, useValue: api },
        { provide: AdminAuth, useValue: { can: () => true } },
      ],
    });
    fixture = TestBed.createComponent(OrderDetailPage);
    await openOrder('SC100001');
  });

  async function openOrder(code: string): Promise<void> {
    fixture.componentRef.setInput('code', code);
    await fixture.whenStable();
  }
  async function press(name: string): Promise<void> {
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.click();
    await fixture.whenStable();
  }
  const reason = (): HTMLInputElement | null =>
    root().querySelector('input[placeholder^="Add a clear"]');
  async function type(input: HTMLInputElement, text: string): Promise<void> {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  it('does not carry a started cancellation over to the next order', async () => {
    await press('Cancel order');
    await type(reason()!, 'Customer called');

    await openOrder('SC100002');
    expect(root().querySelector('h1')?.textContent).toBe('SC100002');
    expect(reason()).toBeNull();
  });

  it('does not carry a typed payment over to the next order', async () => {
    const amount = (): HTMLInputElement =>
      root().querySelector<HTMLInputElement>('input[inputmode=decimal], input[type=number]')!;
    await type(amount(), '720');

    await openOrder('SC100002');
    expect(amount().value).toBe('');
  });

  it('leaves the next order alone when an action on the one before finishes late', async () => {
    const answer = new Subject<AdminOrder>();
    api.transition.mockReturnValue(answer);
    await press('Confirm');
    expect(api.transition).toHaveBeenCalledWith('SC100001', 'confirmed', null);

    await openOrder('SC100002');
    api.get.mockClear();
    await press('Edit');
    answer.next(order('SC100001'));
    answer.complete();
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('colours the payment status by what it is', async () => {
    const badge = (): string =>
      [...root().querySelectorAll('sca-status')].map((s) => s.textContent?.trim()).join('|');
    expect(badge()).toContain('unpaid');

    api.get.mockReturnValueOnce(of(order('SC100003', { payment_status: 'paid' })));
    await openOrder('SC100003');
    expect(badge()).toContain('paid');
  });
});
