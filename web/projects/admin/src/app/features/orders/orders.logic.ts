import { OrderTransition } from '../../core/admin.types';

/** Mirrors backend app/modules/orders/state.py TRANSITIONS. */
const TRANSITIONS: Readonly<Record<string, readonly OrderTransition[]>> = {
  pending: ['confirmed', 'on_hold', 'cancelled'],
  on_hold: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'on_hold', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered', 'delivery_failed'],
  delivery_failed: ['shipped', 'returned'],
  delivered: ['returned'],
};

export function nextStatuses(status: string): readonly OrderTransition[] {
  return TRANSITIONS[status] ?? [];
}

/** Transitions that need a reason recorded in the history. */
export function needsNote(to: OrderTransition): boolean {
  return to === 'cancelled' || to === 'on_hold' || to === 'delivery_failed' || to === 'returned';
}

export const ORDER_STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'New' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'processing', label: 'Packing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'delivery_failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

export const ACTION_LABELS: Record<OrderTransition, string> = {
  confirmed: 'Confirm',
  on_hold: 'Put on hold',
  processing: 'Start packing',
  shipped: 'Mark shipped',
  delivered: 'Mark delivered',
  delivery_failed: 'Delivery failed',
  returned: 'Mark returned',
  cancelled: 'Cancel order',
};

/** Risk score → tone (backend scores 0–100). */
export function riskTone(score: number): string {
  if (score >= 60) return 'bg-red-100 text-red-700';
  if (score >= 30) return 'bg-amber-100 text-amber-800';
  return 'bg-green-100 text-green-700';
}
