import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { OrderSummary } from '../../core/api.types';
import { I18nStore, Locale } from '../../core/i18n.store';
import { OrderService } from '../../core/services';
import { wordsOf } from '../../testing/words-of';
import { OrdersPage } from './orders.page';

const ORDER: OrderSummary = {
  code: 'SC100123',
  status: 'shipped',
  payment_status: 'unpaid',
  payment_method: 'cod',
  grand_total: '2020.00',
  item_count: 2,
  first_image: null,
  created_at: '2026-01-05T04:30:00Z',
};

describe('OrdersPage', () => {
  async function show(items: OrderSummary[], locale: Locale = 'en'): Promise<HTMLElement> {
    const meta = { page: 1, limit: 10, total: items.length };
    const orders = { myOrders: () => of({ items, meta }) };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: OrderService, useValue: orders }],
    });
    TestBed.inject(I18nStore).set(locale);
    const fixture = TestBed.createComponent(OrdersPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('sums up every order', async () => {
    const root = await show([ORDER, { ...ORDER, code: 'SC100122', item_count: 1 }]);
    expect([...root.querySelectorAll('li')].map(wordsOf)).toEqual([
      'Order SC100123 On the way Placed 5 Jan 2026 · 2 items Cash on delivery Total: ৳2,020 View order',
      'Order SC100122 On the way Placed 5 Jan 2026 · 1 item Cash on delivery Total: ৳2,020 View order',
    ]);
  });

  it('sums them up in Bangla', async () => {
    const root = await show([ORDER], 'bn');
    expect(wordsOf(root.querySelector('h1'))).toBe('আমার অর্ডার');
    expect(wordsOf(root.querySelector('li'))).toBe(
      'অর্ডার SC100123 ডেলিভারির পথে অর্ডারের তারিখ: ৫ জানুয়ারি ২০২৬ · ২টি পণ্য ' +
        'ক্যাশ অন ডেলিভারি সর্বমোট: ৳২,০২০ অর্ডার দেখুন',
    );
    const link = root.querySelector<HTMLAnchorElement>('li a')!;
    expect(link.getAttribute('aria-label')).toBe('অর্ডার SC100123 দেখুন');
  });

  it('invites a shopper without orders to the shop', async () => {
    const root = await show([], 'bn');
    expect(wordsOf(root)).toBe(
      'আমার অর্ডার এখনো কোনো অর্ডার নেই অর্ডার করলে এখানে দেখতে পাবেন। কেনাকাটা চালিয়ে যান',
    );
  });
});
