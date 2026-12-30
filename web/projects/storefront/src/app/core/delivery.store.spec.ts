import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { ShippingZone } from './api.types';
import { DeliveryStore, deliveryDays, freeDeliveryFrom } from './delivery.store';
import { LocationService } from './services';

const zone = (code: string, days: [number, number], threshold: string | null): ShippingZone => ({
  id: 1,
  code,
  name: code,
  base_fee: '70.00',
  free_shipping_threshold: threshold,
  est_days_min: days[0],
  est_days_max: days[1],
});
const DHAKA = zone('inside_dhaka', [1, 2], '2000.00');
const OUTSIDE = zone('outside_dhaka', [2, 4], '3000.00');

describe('delivery facts', () => {
  it('span the quickest and the slowest area', () => {
    expect(deliveryDays([DHAKA, OUTSIDE])).toEqual({ min: 1, max: 4 });
    expect(deliveryDays([])).toBeNull();
  });

  it('call delivery free only from the value that counts in every area', () => {
    expect(freeDeliveryFrom([DHAKA, OUTSIDE])).toBe(3000);
    expect(freeDeliveryFrom([DHAKA, zone('islands', [5, 9], null)])).toBeNull();
    expect(freeDeliveryFrom([])).toBeNull();
  });
});

describe('DeliveryStore', () => {
  const store = (shippingZones: () => unknown): DeliveryStore => {
    TestBed.configureTestingModule({
      providers: [{ provide: LocationService, useValue: { shippingZones } }],
    });
    return TestBed.inject(DeliveryStore);
  };

  it('takes them from the shipping zones', () => {
    const delivery = store(() => of([DHAKA, OUTSIDE]));

    expect(delivery.days()).toEqual({ min: 1, max: 4 });
    expect(delivery.freeFrom()).toBe(3000);
  });

  it('claims nothing when the zones cannot be loaded', () => {
    const delivery = store(() => throwError(() => new Error('offline')));

    expect([delivery.days(), delivery.freeFrom()]).toEqual([null, null]);
  });
});
