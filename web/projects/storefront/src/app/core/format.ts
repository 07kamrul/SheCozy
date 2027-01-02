import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nStore, Locale } from './i18n.store';
import { Message } from './i18n/message';

const TAKA_EN = new Intl.NumberFormat('en-BD', { maximumFractionDigits: 0 });
const TAKA_AND_PAISA_EN = new Intl.NumberFormat('en-BD', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const TAKA_BN = new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 });
const TAKA_AND_PAISA_BN = new Intl.NumberFormat('bn-BD', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Whole taka, or `exact` with the paisa of an amount that has some. */
export type TakaPrecision = 'whole' | 'exact';

/** "1250.00" → "৳1,250" (EN) or "৳১,২৫০" (BN) */
export function formatTaka(
  value: string | number | null | undefined,
  precision: TakaPrecision = 'whole',
  locale: Locale = 'en',
): string {
  if (value === null || value === undefined || value === '') return '';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '';
  const exact = precision === 'exact' && !Number.isInteger(n);
  const format =
    locale === 'bn'
      ? exact
        ? TAKA_AND_PAISA_BN
        : TAKA_BN
      : exact
        ? TAKA_AND_PAISA_EN
        : TAKA_EN;
  return `৳${format.format(n)}`;
}

@Pipe({ name: 'taka', pure: false })
export class TakaPipe implements PipeTransform {
  private readonly i18n = inject(I18nStore, { optional: true });

  transform(value: string | number | null | undefined, precision?: TakaPrecision): string {
    return formatTaka(value, precision, this.i18n?.locale() ?? 'en');
  }
}

/** `{{ item.qty | num }}`: a number in the digits of the shopper's language. */
@Pipe({ name: 'num', pure: false })
export class NumPipe implements PipeTransform {
  private readonly i18n = inject(I18nStore);

  transform(value: string | number): string {
    return this.i18n.num(value);
  }
}

/** Bangladeshi mobile: 01XXXXXXXXX, optionally prefixed with +88 / 88. */
export const BD_PHONE_PATTERN = /^(?:\+?88)?01[3-9]\d{8}$/;

export const ORDER_STATUS: Names = {
  pending: { en: 'Order placed', bn: 'অর্ডার গৃহীত' },
  payment_pending: { en: 'Awaiting payment', bn: 'পেমেন্ট অপেক্ষমাণ' },
  on_hold: { en: 'Under review', bn: 'যাচাই চলছে' },
  confirmed: { en: 'Confirmed', bn: 'নিশ্চিত' },
  processing: { en: 'Packing', bn: 'প্যাকিং চলছে' },
  shipped: { en: 'On the way', bn: 'ডেলিভারির পথে' },
  delivered: { en: 'Delivered', bn: 'ডেলিভারি সম্পন্ন' },
  delivery_failed: { en: 'Delivery attempt failed', bn: 'ডেলিভারি করা যায়নি' },
  returned: { en: 'Returned', bn: 'ফেরত এসেছে' },
  cancelled: { en: 'Cancelled', bn: 'বাতিল' },
};

/** True for a step that did not bring the order to the shopper. */
export function hasFailed(status: string): boolean {
  return ['cancelled', 'returned', 'delivery_failed'].includes(status);
}

/** Colours of the badge that shows the state of an order. */
export function statusLook(status: string): string {
  if (hasFailed(status)) return 'bg-error-soft text-error';
  if (['pending', 'payment_pending', 'on_hold'].includes(status))
    return 'bg-warning-soft text-warning';
  return 'bg-success-soft text-success';
}

/** The words for the values that a field of the API can have. */
export type Names = Readonly<Record<string, Message>>;

/** "awaiting_pickup" → "Awaiting pickup" */
function readable(value: string): string {
  const words = value.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** `{{ parcel.status | named: parcelStatus }}`. A value without words yet is only made readable. */
@Pipe({ name: 'named', pure: false })
export class NamedPipe implements PipeTransform {
  private readonly i18n = inject(I18nStore);

  transform(value: string, names: Names): string {
    const words = names[value];
    return words ? this.i18n.t(words) : readable(value);
  }
}

/** The state of an order in words. One that is not known yet is shown as it is. */
@Pipe({ name: 'orderStatus', pure: false })
export class OrderStatusPipe implements PipeTransform {
  private readonly i18n = inject(I18nStore);

  transform(status: string): string {
    const words = ORDER_STATUS[status];
    return words ? this.i18n.t(words) : status;
  }
}
