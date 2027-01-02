import { Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Cart } from '../core/api.types';
import { CartStore } from '../core/cart.store';
import { DeliveryStore } from '../core/delivery.store';
import { I18nStore } from '../core/i18n.store';
import { wordsOf } from '../testing/words-of';
import { CartDrawerComponent } from './cart-drawer';
import { MiniCartComponent } from './mini-cart';

const CART = {
  token: 't',
  item_count: 2,
  subtotal: '1300.00',
  discount: '0.00',
  items: [
    {
      id: 1,
      product_slug: 'lace-bra',
      product_name: 'Lace Bra',
      product_name_bn: 'লেইস ব্রা',
      variant_label: '34B / Rose',
      variant_label_bn: '34B / গোলাপি',
      warning: 'Only 2 left',
      warning_bn: 'মাত্র ২টি আছে',
      image_url: null,
      qty: 2,
      available: 2,
      unit_price: '650.00',
      line_total: '1300.00',
    },
  ],
} as unknown as Cart;

/** The bag in the menu of a computer, and the one that slides in. */
describe('the bag beside the page, in Bangla', () => {
  async function show(component: Type<unknown>): Promise<HTMLElement> {
    const store = {
      cart: signal(CART),
      count: signal(2),
      isEmpty: signal(false),
      busy: signal(false),
      drawerOpen: signal(true),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CartStore, useValue: store },
        { provide: DeliveryStore, useValue: { freeFrom: signal(2000) } },
      ],
    });
    TestBed.inject(I18nStore).set('bn');
    const fixture = TestBed.createComponent(component);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('sums up a product in the menu', async () => {
    const bag = await show(MiniCartComponent);
    expect(wordsOf(bag.querySelector('li'))).toBe('লেইস ব্রা 34B / গোলাপি × ২ ৳১,৩০০');
  });

  it('sums it up with a warning and the way to free delivery', async () => {
    const bag = await show(CartDrawerComponent);
    expect(wordsOf(bag.querySelector('h2'))).toBe('শপিং ব্যাগ (২)');
    expect(wordsOf(bag.querySelector('li'))).toBe('লেইস ব্রা 34B / গোলাপি মাত্র ২টি আছে ২ ৳১,৩০০');
    expect(wordsOf(bag.querySelector('sc-free-delivery-note'))).toBe(
      'আর ৳৭০০-এর পণ্য নিলে ডেলিভারি ফ্রি',
    );
  });
});
