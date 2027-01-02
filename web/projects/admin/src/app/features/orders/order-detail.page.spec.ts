import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailure } from '@shecozy/core/api';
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
    amount_due: '720.00',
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

  describe('the reason for a status', () => {
    const forCustomer = (): HTMLInputElement => root().querySelector('form input[type=checkbox]')!;
    async function submit(): Promise<void> {
      root().querySelector<HTMLButtonElement>('form button[type=submit]')!.click();
      await fixture.whenStable();
    }

    beforeEach(() => api.transition.mockReturnValue(of(order('SC100001'))));

    it('stays with staff unless they show it to the customer', async () => {
      await press('Cancel order');
      await type(reason()!, 'Fake number');
      await submit();
      expect(api.transition).toHaveBeenLastCalledWith(
        'SC100001',
        'cancelled',
        'Fake number',
        false,
      );

      await press('Cancel order');
      await type(reason()!, 'Out of stock');
      forCustomer().click();
      await submit();
      expect(api.transition).toHaveBeenLastCalledWith(
        'SC100001',
        'cancelled',
        'Out of stock',
        true,
      );
    });

    it('does not keep the choice of an earlier reason', async () => {
      await press('Cancel order');
      forCustomer().click();
      await press('Cancel');

      await press('Cancel order');

      expect(forCustomer().checked).toBe(false);
    });
  });

  it('marks the notes that the customer reads as well', async () => {
    const event = {
      from_status: null,
      to_status: 'cancelled',
      actor_type: 'staff',
      created_at: '',
    };
    const history = [
      { ...event, note: 'Fake number', is_note_public: false },
      { ...event, note: 'Out of stock', is_note_public: true },
    ];
    api.get.mockReturnValueOnce(of(order('SC100004', { history })));
    await openOrder('SC100004');

    const notes = [...root().querySelectorAll('ol li')].map((li) => li.textContent);

    expect(notes[0]).not.toContain('Shown to the customer');
    expect(notes[1]).toContain('Shown to the customer');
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
    expect(api.transition).toHaveBeenCalledWith('SC100001', 'confirmed', null, false);

    await openOrder('SC100002');
    api.get.mockClear();
    await press('Edit');
    answer.next(order('SC100001'));
    answer.complete();
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
    expect(api.get).not.toHaveBeenCalled();
  });

  describe('the parcel label', () => {
    let pages: Blob[];

    beforeEach(() => {
      pages = [];
      vi.spyOn(window, 'open').mockReturnValue(null);
      vi.spyOn(URL, 'createObjectURL').mockImplementation((page) => {
        pages.push(page as Blob);
        return 'blob:label';
      });
    });
    afterEach(() => vi.restoreAllMocks());

    async function label(changes: Partial<AdminOrder>): Promise<string> {
      api.get.mockReturnValueOnce(of(order('SC100005', changes)));
      await openOrder('SC100005');
      await press('4×6 Label');
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsText(pages[0]);
      });
    }

    it('tells the courier to collect nothing for a prepaid order', async () => {
      const payment = { id: 1, method: 'bkash', provider_txn_id: 'T1', amount: '720.00' };
      const paid = { ...payment, status: 'succeeded', paid_at: null, created_at: '' };

      const html = await label({ payment_status: 'paid', payments: [paid], amount_due: '0.00' });

      expect(html).toContain('PREPAID — COLLECT NOTHING');
      expect(html).not.toContain('COLLECT: Tk');
    });

    it('asks only for the rest when an advance was paid', async () => {
      const html = await label({ payment_status: 'partially_paid', amount_due: '520.00' });

      expect(html).toContain('COLLECT: Tk 520.00');
    });
  });

  it('says why an order could not be loaded', async () => {
    api.get.mockReturnValueOnce(
      throwError(() => new ApiFailure('NOT_FOUND', 'Order not found', 404)),
    );
    await openOrder('SC100009');
    expect(root().textContent).toContain('Order not found');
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
