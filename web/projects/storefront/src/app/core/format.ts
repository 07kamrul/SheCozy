import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nStore, Locale } from './i18n.store';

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

/** Bangladeshi mobile: 01XXXXXXXXX, optionally prefixed with +88 / 88. */
export const BD_PHONE_PATTERN = /^(?:\+?88)?01[3-9]\d{8}$/;

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: 'Order placed',
  payment_pending: 'Awaiting payment',
  on_hold: 'Under review',
  confirmed: 'Confirmed',
  processing: 'Packing',
  shipped: 'On the way',
  delivered: 'Delivered',
  delivery_failed: 'Delivery attempt failed',
  returned: 'Returned',
  cancelled: 'Cancelled',
};

export const ORDER_STATUS_LABELS_BN: Record<string, string> = {
  pending: 'অর্ডার গৃহীত',
  payment_pending: 'পেমেন্ট অপেক্ষমাণ',
  on_hold: 'যাচাই চলছে',
  confirmed: 'নিশ্চিত',
  processing: 'প্যাকিং চলছে',
  shipped: 'ডেলিভারির পথে',
  delivered: 'ডেলিভারি সম্পন্ন',
  delivery_failed: 'ডেলিভারি ব্যর্থ',
  returned: 'রিটার্ন হয়েছে',
  cancelled: 'বাতিল',
};

const PAYMENT_LABELS: Readonly<Record<string, string>> = {
  cod: 'Cash on delivery',
  bkash: 'bKash',
  sslcommerz: 'Card / Mobile banking',
};

export function paymentLabel(method: string): string {
  return PAYMENT_LABELS[method] ?? method;
}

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

@Pipe({ name: 'orderStatus', pure: false })
export class OrderStatusPipe implements PipeTransform {
  private readonly i18n = inject(I18nStore, { optional: true });

  transform(status: string): string {
    if (this.i18n?.locale() === 'bn') return ORDER_STATUS_LABELS_BN[status] ?? status;
    return ORDER_STATUS_LABELS[status] ?? status;
  }
}
