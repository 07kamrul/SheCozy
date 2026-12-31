import { describe, expect, it } from 'vitest';

import { ORDER_STATUS_LABELS, formatTaka, paymentLabel, statusLook } from './format';

describe('statusLook', () => {
  it('has fitting colours for every status', () => {
    const looks = Object.keys(ORDER_STATUS_LABELS).map((status) => [status, statusLook(status)]);
    expect(Object.fromEntries(looks)).toEqual({
      pending: 'bg-warning-soft text-warning',
      payment_pending: 'bg-warning-soft text-warning',
      on_hold: 'bg-warning-soft text-warning',
      confirmed: 'bg-success-soft text-success',
      processing: 'bg-success-soft text-success',
      shipped: 'bg-success-soft text-success',
      delivered: 'bg-success-soft text-success',
      delivery_failed: 'bg-error-soft text-error',
      returned: 'bg-error-soft text-error',
      cancelled: 'bg-error-soft text-error',
    });
  });
});

describe('formatTaka', () => {
  it('writes whole amounts and leaves out what is not a number', () => {
    expect(formatTaka('1250.00')).toBe('৳1,250');
    expect(formatTaka(0)).toBe('৳0');
    expect([formatTaka(null), formatTaka(''), formatTaka('soon')]).toEqual(['', '', '']);
  });

  it('writes the paisa of an exact amount, when it has any', () => {
    expect(formatTaka('616.67')).toBe('৳617');
    expect(formatTaka('616.67', 'exact')).toBe('৳616.67');
    expect(formatTaka('1250.50', 'exact')).toBe('৳1,250.50');
    expect(formatTaka('910.00', 'exact')).toBe('৳910');
  });
});

describe('paymentLabel', () => {
  it('names the usual ways to pay and keeps an unknown one as it is', () => {
    expect(paymentLabel('cod')).toBe('Cash on delivery');
    expect(paymentLabel('nagad')).toBe('nagad');
  });
});
