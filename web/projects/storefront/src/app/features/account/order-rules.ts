import { Order } from '../../core/api.types';

/** Mirrors backend orders/state.py CUSTOMER_CANCELLABLE. */
const CANCELLABLE = new Set(['pending', 'confirmed']);
/** An order is "returned" as soon as one piece came back; the others can still follow. */
const RETURNABLE = new Set(['delivered', 'returned']);
const RETURN_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export function canCancel(status: string): boolean {
  return CANCELLABLE.has(status);
}

/**
 * Delivered within the last 3 days (backend still enforces the window and panty exclusion).
 * The first delivery counts: a parcel sent back after a refused return gets no new days.
 */
export function canRequestReturn(order: Pick<Order, 'status' | 'history'>, now: Date): boolean {
  if (!RETURNABLE.has(order.status)) return false;
  const delivered = order.history.find((e) => e.to_status === 'delivered');
  if (!delivered) return false;
  return now.getTime() - new Date(delivered.created_at).getTime() <= RETURN_WINDOW_MS;
}
