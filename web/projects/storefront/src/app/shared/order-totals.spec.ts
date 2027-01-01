import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ShippingZone } from '../core/api.types';
import { DeliveryStore } from '../core/delivery.store';
import { I18nStore } from '../core/i18n.store';
import { OrderTotalsComponent, Totals } from './order-totals';

const TOTALS: Totals = {
  subtotal: '650.00',
  discount_total: '50.00',
  shipping_fee: '70.00',
  grand_total: '670.00',
  coupon_code: 'EID10',
};
const zone = (code: string, name: string): ShippingZone => ({
  id: 1,
  code,
  name,
  base_fee: '70.00',
  free_shipping_threshold: null,
  est_days_min: 1,
  est_days_max: 2,
});

describe('OrderTotalsComponent', () => {
  beforeEach(() => {
    const zones = signal([
      zone('inside_dhaka', 'Inside Dhaka'),
      zone('hill_tracts', 'Hill Tracts'),
    ]);
    TestBed.configureTestingModule({
      providers: [{ provide: DeliveryStore, useValue: { zones } }],
    });
  });

  function lines(totals: Totals, zoneName: string | null = null): string[] {
    const fixture = TestBed.createComponent(OrderTotalsComponent);
    fixture.componentRef.setInput('totals', totals);
    fixture.componentRef.setInput('zone', zoneName);
    fixture.detectChanges();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll('dl > div')].map((line) =>
      [...line.children].map((part) => part.textContent!.replace(/\s+/g, ' ').trim()).join(' '),
    );
  }

  it('lists what the order costs', () => {
    expect(lines(TOTALS, 'Inside Dhaka')).toEqual([
      'Subtotal ৳650',
      'Discount (EID10) −৳50',
      'Delivery (Inside Dhaka) ৳70',
      'Total ৳670',
    ]);
  });

  it('names every line and the usual zones in Bangla', () => {
    TestBed.inject(I18nStore).set('bn');
    expect(lines(TOTALS, 'Inside Dhaka')).toEqual([
      'সাবটোটাল ৳৬৫০',
      'ছাড় (EID10) −৳৫০',
      'ডেলিভারি (ঢাকার ভেতরে) ৳৭০',
      'সর্বমোট ৳৬৭০',
    ]);
  });

  it('keeps the name of a zone that the shop added itself', () => {
    TestBed.inject(I18nStore).set('bn');
    expect(lines(TOTALS, 'Hill Tracts')[2]).toBe('ডেলিভারি (Hill Tracts) ৳৭০');
  });

  it('leaves out a discount of nothing and calls a charge of nothing free', () => {
    const totals = { ...TOTALS, discount_total: '0.00', shipping_fee: '0.00', coupon_code: null };
    expect(lines(totals)).toEqual(['Subtotal ৳650', 'Delivery Free', 'Total ৳670']);
    TestBed.inject(I18nStore).set('bn');
    expect(lines(totals)[1]).toBe('ডেলিভারি ফ্রি');
  });
});
