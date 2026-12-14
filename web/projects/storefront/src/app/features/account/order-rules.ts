import { Order } from '../../core/api.types';

/** Mirrors backend orders/state.py CUSTOMER_CANCELLABLE. */
const CANCELLABLE = new Set(['pending', 'confirmed']);
const RETURN_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export function canCancel(status: string): boolean {
  return CANCELLABLE.has(status);
}

/** Delivered within the last 3 days (backend still enforces the window and panty exclusion). */
export function canRequestReturn(order: Pick<Order, 'status' | 'history'>, now: Date): boolean {
  if (order.status !== 'delivered') return false;
  const delivered = [...order.history].reverse().find((e) => e.to_status === 'delivered');
  if (!delivered) return false;
  return now.getTime() - new Date(delivered.created_at).getTime() <= RETURN_WINDOW_MS;
}
