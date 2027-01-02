import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { NamedPipe, ORDER_STATUS, OrderStatusPipe, formatTaka, statusLook } from './format';
import { I18nStore } from './i18n.store';

describe('statusLook', () => {
  it('has fitting colours for every status', () => {
    const looks = Object.keys(ORDER_STATUS).map((status) => [status, statusLook(status)]);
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

describe('OrderStatusPipe', () => {
  let status: OrderStatusPipe;

  beforeEach(() => (status = TestBed.runInInjectionContext(() => new OrderStatusPipe())));

  it('follows the language of the shopper', () => {
    expect(status.transform('shipped')).toBe('On the way');
    TestBed.inject(I18nStore).set('bn');
    expect(status.transform('shipped')).toBe('ডেলিভারির পথে');
  });

  it('shows a status that is not known yet as it is', () => {
    expect(status.transform('lost')).toBe('lost');
  });
});

describe('NamedPipe', () => {
  const PARCEL = { in_transit: { en: 'In transit', bn: 'পথে আছে' } };
  let named: NamedPipe;

  beforeEach(() => (named = TestBed.runInInjectionContext(() => new NamedPipe())));

  it('gives the words for a value of the API in the language of the shopper', () => {
    expect(named.transform('in_transit', PARCEL)).toBe('In transit');
    TestBed.inject(I18nStore).set('bn');
    expect(named.transform('in_transit', PARCEL)).toBe('পথে আছে');
  });

  it('makes a value readable that has no words yet', () => {
    expect(named.transform('awaiting_pickup', PARCEL)).toBe('Awaiting pickup');
    expect(named.transform('', PARCEL)).toBe('');
  });
});
