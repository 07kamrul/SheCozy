import { Pipe, PipeTransform } from '@angular/core';

const TAKA = new Intl.NumberFormat('en-BD', { maximumFractionDigits: 0 });
const TAKA_AND_PAISA = new Intl.NumberFormat('en-BD', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Whole taka, or `exact` with the paisa of an amount that has some. */
export type TakaPrecision = 'whole' | 'exact';

/** "1250.00" → "৳1,250" */
export function formatTaka(
  value: string | number | null | undefined,
  precision: TakaPrecision = 'whole',
): string {
  if (value === null || value === undefined || value === '') return '';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '';
  const format = precision === 'exact' && !Number.isInteger(n) ? TAKA_AND_PAISA : TAKA;
  return `৳${format.format(n)}`;
}

@Pipe({ name: 'taka' })
export class TakaPipe implements PipeTransform {
  transform(value: string | number | null | undefined, precision?: TakaPrecision): string {
    return formatTaka(value, precision);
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

@Pipe({ name: 'orderStatus' })
export class OrderStatusPipe implements PipeTransform {
  transform(status: string): string {
    return ORDER_STATUS_LABELS[status] ?? status;
  }
}
