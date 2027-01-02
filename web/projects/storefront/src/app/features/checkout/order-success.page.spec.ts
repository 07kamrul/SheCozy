import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Analytics } from '../../core/analytics.service';
import { Order } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { I18nStore } from '../../core/i18n.store';
import { OrderService } from '../../core/services';
import { wordsOf } from '../../testing/words-of';
import { OrderSuccessPage } from './order-success.page';

describe('OrderSuccessPage', () => {
  it('names the order and leaves the bag alone, which a 1-click order did not touch', async () => {
    const bag = { reset: vi.fn(), load: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { isLoggedIn: () => false } },
        { provide: OrderService, useValue: {} },
        { provide: Analytics, useValue: { trackPurchaseOnce: vi.fn() } },
        { provide: CartStore, useValue: bag },
      ],
    });
    const fixture = TestBed.createComponent(OrderSuccessPage);
    fixture.componentRef.setInput('code', 'SC100004');
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('SC100004');
    expect(bag.reset).not.toHaveBeenCalled();
  });

  it('thanks the shopper in Bangla and sums up the order', async () => {
    const order: Order = {
      code: 'SC100004',
      status: 'pending',
      payment_status: 'unpaid',
      payment_method: 'cod',
      customer_name: 'নুসরাত জাহান',
      phone: '+8801712345678',
      address_text: 'Mirpur, Dhaka',
      address_text_bn: 'মিরপুর, ঢাকা',
      subtotal: '650.00',
      discount_total: '0.00',
      shipping_fee: '70.00',
      grand_total: '720.00',
      coupon_code: null,
      created_at: '2026-01-05T04:30:00Z',
      items: [],
      history: [],
      shipments: [],
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { isLoggedIn: () => true } },
        { provide: OrderService, useValue: { myOrder: () => of(order) } },
        { provide: Analytics, useValue: { trackPurchaseOnce: vi.fn() } },
      ],
    });
    TestBed.inject(I18nStore).set('bn');
    const fixture = TestBed.createComponent(OrderSuccessPage);
    fixture.componentRef.setInput('code', order.code);
    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    const read = (selector: string): string[] => [...root.querySelectorAll(selector)].map(wordsOf);
    expect(read('h1, h2')).toEqual(['অর্ডারের জন্য ধন্যবাদ!', 'অর্ডারের বিস্তারিত']);
    expect(read('a')).toEqual(['অর্ডার ট্র্যাক করুন', 'কেনাকাটা চালিয়ে যান', 'আমার অর্ডার']);
    expect(read('h1 + p')).toEqual(['অর্ডার SC100004 · ক্যাশ অন ডেলিভারি (৳৭২০)']);
    expect(read('h2 + div p')).toEqual([
      'অবস্থা: অর্ডার গৃহীত',
      'পেমেন্ট: পরিশোধ হয়নি',
      'ডেলিভারি ঠিকানা: নুসরাত জাহান, মিরপুর, ঢাকা',
    ]);
  });
});
