import { describe, expect, it } from 'vitest';

import { ApiFailure } from '../../core/api';
import {
  isSafePaymentUrl,
  localPhone,
  newIdempotencyKey,
  normalizePhone,
  placedOrderUrl,
  validateCheckout,
} from './checkout.logic';

const valid = {
  name: 'Nusrat Jahan',
  phone: '01712345678',
  email: '',
  areaId: 3,
  addressLine: 'House 12, Road 5, Dhanmondi',
};

describe('normalizePhone', () => {
  it.each([
    ['01712345678', '+8801712345678'],
    ['+8801712345678', '+8801712345678'],
    ['8801712345678', '+8801712345678'],
    ['01712 345-678', '+8801712345678'],
  ])('normalizes %s', (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });

  it.each(['0171234567', '01212345678', 'abc', ''])('rejects %s', (raw) => {
    expect(normalizePhone(raw)).toBeNull();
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
    expect(validateCheckout(valid)).toEqual({});
  });

  it('flags every invalid required field', () => {
    const errors = validateCheckout({
      name: ' ',
      phone: '123',
      email: 'bad',
      areaId: null,
      addressLine: 'x',
    });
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

describe('placedOrderUrl', () => {
  const refused = new ApiFailure('ORDER_ALREADY_PLACED', 'Already placed', 409, {
    order_code: 'SC100004',
  });

  it.each([
    ['cod', '/order/SC100004/success'],
    ['bkash', '/payment/result?code=SC100004&status=unknown'],
    ['sslcommerz', '/payment/result?code=SC100004&status=unknown'],
  ] as const)('leads from an order that was already placed with %s to %s', (method, url) => {
    expect(placedOrderUrl(refused, method)).toBe(url);
  });

  it('is empty for every other problem', () => {
    expect(placedOrderUrl(new ApiFailure('OUT_OF_STOCK', 'Sold out', 409), 'cod')).toBeNull();
    expect(placedOrderUrl(new Error('offline'), 'cod')).toBeNull();
  });
});

describe('newIdempotencyKey', () => {
  it('returns unique non-empty keys', () => {
    const a = newIdempotencyKey();
    expect(a.length).toBeGreaterThan(8);
    expect(newIdempotencyKey()).not.toBe(a);
  });
});
