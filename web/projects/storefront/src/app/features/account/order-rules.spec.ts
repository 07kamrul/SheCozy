import { describe, expect, it } from 'vitest';

import { canCancel, canRequestReturn } from './order-rules';

const deliveredAt = (iso: string) => ({
  status: 'delivered',
  history: [
    { from_status: null, to_status: 'pending', note: null, created_at: '2026-12-01T10:00:00Z' },
    { from_status: 'shipped', to_status: 'delivered', note: null, created_at: iso },
  ],
});

describe('canCancel', () => {
  it('allows cancelling before packing only', () => {
    expect(canCancel('pending')).toBe(true);
    expect(canCancel('confirmed')).toBe(true);
    expect(canCancel('on_hold')).toBe(false);
    expect(canCancel('processing')).toBe(false);
    expect(canCancel('shipped')).toBe(false);
  });
});

describe('canRequestReturn', () => {
  const now = new Date('2026-12-10T12:00:00Z');

  it('allows requests within 3 days of delivery', () => {
    expect(canRequestReturn(deliveredAt('2026-12-08T12:00:00Z'), now)).toBe(true);
  });

  it('rejects requests after the window', () => {
    expect(canRequestReturn(deliveredAt('2026-12-06T11:00:00Z'), now)).toBe(false);
  });

  it('counts from the first delivery when a return was refused and the parcel sent back', () => {
    const order = deliveredAt('2026-12-06T11:00:00Z');
    const sentBack = [
      {
        from_status: 'delivered',
        to_status: 'returned',
        note: null,
        created_at: '2026-12-08T10:00:00Z',
      },
      {
        from_status: 'returned',
        to_status: 'delivered',
        note: null,
        created_at: '2026-12-09T10:00:00Z',
      },
    ];
    expect(canRequestReturn({ ...order, history: [...order.history, ...sentBack] }, now)).toBe(
      false,
    );
  });

  it('still allows the other pieces after one came back', () => {
    const { history } = deliveredAt('2026-12-08T12:00:00Z');
    expect(canRequestReturn({ status: 'returned', history }, now)).toBe(true);
  });

  it('rejects a parcel that came back without ever arriving', () => {
    const history = [
      { from_status: 'shipped', to_status: 'returned', note: null, created_at: now.toISOString() },
    ];
    expect(canRequestReturn({ status: 'returned', history }, now)).toBe(false);
  });

  it('rejects undelivered orders', () => {
    expect(canRequestReturn({ status: 'shipped', history: [] }, now)).toBe(false);
  });
});
