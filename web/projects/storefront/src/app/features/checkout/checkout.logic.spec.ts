import { describe, expect, it } from 'vitest';

import { ApiFailure } from '../../core/api';
import {
  isSafePaymentUrl,
  localPhone,
  newIdempotencyKey,
  normalizeCode,
  normalizePhone,
  placedOrderIn,
  placedOrderPage,
  validateCheckout,
} from './checkout.logic';

const valid = {
  name: 'Nusrat Jahan',
  phone: '01712345678',
  email: '',
  areaId: 3,
  addressLine: 'House 12, Road 5, Dhanmondi',
};
const inEnglish = (en: string): string => en;

describe('normalizePhone', () => {
  it.each([
    ['01712345678', '+8801712345678'],
    ['+8801712345678', '+8801712345678'],
    ['8801712345678', '+8801712345678'],
    ['01712 345-678', '+8801712345678'],
    ['০১৭১২ ৩৪৫-৬৭৮', '+8801712345678'],
    ['+৮৮০১৭১২৩৪৫৬৭৮', '+8801712345678'],
  ])('normalizes %s', (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });

  it.each(['0171234567', '01212345678', 'abc', ''])('rejects %s', (raw) => {
    expect(normalizePhone(raw)).toBeNull();
  });
});

describe('normalizeCode', () => {
  it.each([' 123456 ', '১২৩৪৫৬'])('reads the code "%s"', (raw) => {
    expect(normalizeCode(raw)).toBe('123456');
  });
});

describe('localPhone', () => {
  it('strips the +88 prefix and handles empty values', () => {
    expect(localPhone('+8801712345678')).toBe('01712345678');
    expect(localPhone(null)).toBe('');
  });
});

describe('validateCheckout', () => {
  it('accepts a complete form', () => {
    expect(validateCheckout(valid, inEnglish)).toEqual({});
  });

  it('flags every invalid required field', () => {
    const errors = validateCheckout(
      { name: ' ', phone: '123', email: 'bad', areaId: null, addressLine: 'x' },
      inEnglish,
    );
    expect(Object.keys(errors).sort()).toEqual(['addressLine', 'areaId', 'email', 'name', 'phone']);
  });
});

describe('isSafePaymentUrl', () => {
  it('allows https and local http only', () => {
    expect(isSafePaymentUrl('https://sandbox.sslcommerz.com/pay')).toBe(true);
    expect(isSafePaymentUrl('http://localhost:8000/fake-pay')).toBe(true);
    expect(isSafePaymentUrl('http://evil.example/pay')).toBe(false);
    expect(isSafePaymentUrl('javascript:alert(1)')).toBe(false);
    expect(isSafePaymentUrl('not a url')).toBe(false);
  });
});

describe('placedOrderPage', () => {
  it.each([
    ['cod', 'unpaid', '/order/SC100004/success'],
    ['bkash', 'paid', '/order/SC100004/success'],
    ['bkash', 'pending', '/payment/result?code=SC100004&status=unknown'],
    ['sslcommerz', 'failed', '/payment/result?code=SC100004&status=unknown'],
    ['bkash', 'partially_paid', '/payment/result?code=SC100004&status=unknown'],
  ])('leads from an order with %s that is %s to %s', (payment_method, payment_status, page) => {
    const order = { code: 'SC100004', status: 'pending', payment_method, payment_status };
    expect(placedOrderPage(order)).toBe(page);
  });
});

describe('placedOrderIn', () => {
  const refusal = (details: Record<string, unknown>) =>
    new ApiFailure('ORDER_ALREADY_PLACED', 'Already placed', 409, details);

  it('reads the saved order', () => {
    const details = {
      order_code: 'SC100004',
      status: 'pending',
      payment_method: 'bkash',
      payment_status: 'failed',
    };
    expect(placedOrderIn(refusal(details))).toEqual({
      code: 'SC100004',
      status: 'pending',
      payment_method: 'bkash',
      payment_status: 'failed',
    });
  });

  it.each([{}, { variant_ids: [5] }, { order_code: 7 }, { order_code: '../admin' }])(
    'finds none in %j',
    (details) => {
      expect(placedOrderIn(refusal(details))).toBeNull();
    },
  );
});

describe('newIdempotencyKey', () => {
  it('returns unique non-empty keys', () => {
    const a = newIdempotencyKey();
    expect(a.length).toBeGreaterThan(8);
    expect(newIdempotencyKey()).not.toBe(a);
  });
});

describe('validateCheckout in the shopper’s language', () => {
  const EMPTY = { name: '', phone: '', email: 'x', areaId: null, addressLine: '' };

  it('words every problem with the chosen wording', () => {
    const errors = validateCheckout(EMPTY, (_en, bn) => bn);

    expect(Object.values(errors)).toHaveLength(5);
    for (const message of Object.values(errors)) expect(message).toMatch(/[\u0980-\u09ff]/);
  });

  it('words them in English, too', () => {
    expect(validateCheckout(EMPTY, inEnglish).name).toBe('Please enter your full name.');
  });
});
