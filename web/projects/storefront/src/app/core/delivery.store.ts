import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';

import { ShippingZone } from './api.types';
import { I18nStore } from './i18n.store';
import { MessageKey } from './i18n/en';
import { PageData } from './page-data';
import { LocationService } from './services';

export interface DayRange {
  min: number;
  max: number;
}

/** From the quickest day in any area to the slowest. */
export function deliveryDays(zones: readonly ShippingZone[]): DayRange | null {
  if (!zones.length) return null;
  return {
    min: Math.min(...zones.map((zone) => zone.est_days_min)),
    max: Math.max(...zones.map((zone) => zone.est_days_max)),
  };
}

/** Order value from which delivery is free in every area, or null if some area never delivers for free. */
export function freeDeliveryFrom(zones: readonly ShippingZone[]): number | null {
  if (!zones.length || zones.some((zone) => zone.free_shipping_threshold === null)) return null;
  return Math.max(...zones.map((zone) => Number(zone.free_shipping_threshold)));
}

const BANGLA_NAMES: Readonly<Record<string, MessageKey>> = {
  inside_dhaka: 'zone.inside_dhaka',
  suburban_dhaka: 'zone.suburban_dhaka',
  outside_dhaka: 'zone.outside_dhaka',
};

/** The usual zones have a Bangla name. All others keep the one that was saved in admin. */
export function zoneName(i18n: I18nStore, { code, name }: ShippingZone): string {
  const key = BANGLA_NAMES[code];
  return key && i18n.locale() === 'bn' ? i18n.t(key) : name;
}

/** Delivery times and prices as set in admin under Shipping zones. Empty when they cannot be loaded. */
@Injectable({ providedIn: 'root' })
export class DeliveryStore {
  readonly zones = toSignal(
    inject(PageData)
      .handOver('shipping-zones', inject(LocationService).shippingZones())
      .pipe(catchError(() => of([] as ShippingZone[]))),
    { initialValue: [] as ShippingZone[] },
  );
  readonly days = computed(() => deliveryDays(this.zones()));
  readonly freeFrom = computed(() => freeDeliveryFrom(this.zones()));
}
