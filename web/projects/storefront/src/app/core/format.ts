import { Pipe, PipeTransform } from '@angular/core';

const TAKA = new Intl.NumberFormat('en-BD', { maximumFractionDigits: 0 });

/** "1250.00" → "৳1,250" */
export function formatTaka(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? `৳${TAKA.format(n)}` : '';
}

@Pipe({ name: 'taka' })
export class TakaPipe implements PipeTransform {
  transform(value: string | number | null | undefined): string {
    return formatTaka(value);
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

@Pipe({ name: 'orderStatus' })
export class OrderStatusPipe implements PipeTransform {
  transform(status: string): string {
    return ORDER_STATUS_LABELS[status] ?? status;
  }
}
