import { TestBed } from '@angular/core/testing';

import { I18nStore } from '../../core/i18n.store';
import { orderMessage } from './order-message';

const ORDER = {
  product: 'Lace Bra',
  options: [
    { name: 'Size', value: '34B' },
    { name: 'Color', value: 'Rose' },
  ],
  qty: 2,
  url: 'https://shop.test/product/lace-bra',
};

describe('orderMessage', () => {
  it('names the product, what was chosen, how many, and links to it', () => {
    expect(orderMessage(TestBed.inject(I18nStore), ORDER)).toBe(
      [
        "Hi, I'd like to order:",
        'Lace Bra',
        'Size: 34B, Color: Rose',
        'Quantity: 2',
        'https://shop.test/product/lace-bra',
      ].join('\n'),
    );
  });

  it('leaves the line with options out while nothing is chosen', () => {
    const lines = orderMessage(TestBed.inject(I18nStore), { ...ORDER, options: [] }).split('\n');
    expect(lines).toHaveLength(4);
    expect(lines).not.toContain('');
  });

  it('is written in the language of the shopper', () => {
    const i18n = TestBed.inject(I18nStore);
    i18n.set('bn');
    expect(orderMessage(i18n, ORDER)).toContain('অর্ডার করতে চাই');
    i18n.set('en');
  });
});
