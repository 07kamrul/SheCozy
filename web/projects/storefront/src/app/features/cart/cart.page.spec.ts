import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Cart } from '../../core/api.types';
import { CartStore } from '../../core/cart.store';
import { I18nStore, Locale } from '../../core/i18n.store';
import { PageContext } from '../../core/page-context';
import { wordsOf } from '../../testing/words-of';
import { CartPage } from './cart.page';

const CART = {
  token: 't',
  item_count: 1,
  subtotal: '1500.00',
  discount: '150.00',
  items: [
    {
      id: 1,
      product_slug: 'lace-bra',
      product_name: 'Lace Bra',
      product_name_bn: 'লেইস ব্রা',
      variant_label: '34B / Rose',
      variant_label_bn: '34B / গোলাপি',
      warning: 'Only 5 left',
      warning_bn: 'মাত্র ৫টি আছে',
      image_url: null,
      qty: 1,
      available: 5,
      unit_price: '1500.00',
      line_total: '1500.00',
    },
  ],
} as unknown as Cart;

describe('CartPage', () => {
  const cart = {
    cart: signal<Cart | null>(CART),
    count: signal(1),
    busy: signal(false),
    isEmpty: signal(false),
    setQty: vi.fn(),
    remove: vi.fn(),
  };

  async function create(locale: Locale = 'en'): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CartStore, useValue: cart }],
    });
    TestBed.inject(I18nStore).set(locale);
    const fixture = TestBed.createComponent(CartPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('estimates the total with the discount taken off', async () => {
    const page = await create();

    const totals = [...page.querySelectorAll('dl > div')].at(-1)!;

    expect(totals.textContent).toContain('1,350');
  });

  it('tells it all in Bangla, with the numbers too', async () => {
    const page = await create('bn');

    expect(wordsOf(page.querySelector('h1 + p'))).toBe('আপনার ব্যাগে ১টি পণ্য আছে');
    expect(wordsOf(page.querySelector('li'))).toBe(
      'লেইস ব্রা 34B / গোলাপি মাত্র ৫টি আছে ১ ৳১,৫০০ × ১ ৳১,৫০০',
    );
    expect(page.querySelector('li img')!.getAttribute('alt')).toBe('লেইস ব্রা');
    expect(wordsOf(page.querySelector('dl'))).toBe(
      'সাবটোটাল ৳১,৫০০ ছাড় −৳১৫০ ডেলিভারি চেকআউটে হিসাব হবে আনুমানিক সর্বমোট ৳১,৩৫০',
    );
  });

  it('counts a single product as one', async () => {
    const page = await create();
    expect(wordsOf(page.querySelector('h1 + p'))).toBe('1 item in your bag');
  });

  it('keeps that total and the way to the checkout in a bar for phones', async () => {
    const page = await create();

    const bar = page.querySelector('[data-testid=cart-bar]')!;

    expect(bar.textContent).toContain('1,350');
    expect(bar.querySelector('a')!.getAttribute('href')).toBe('/checkout');
    expect(TestBed.inject(PageContext).stickyBarVisible()).toBe(true);
  });
});
