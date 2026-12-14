import { describe, expect, it } from 'vitest';

import { needsNote, nextStatuses, riskTone } from './orders.logic';

describe('nextStatuses', () => {
  it('mirrors the backend state machine', () => {
    expect(nextStatuses('pending')).toEqual(['confirmed', 'on_hold', 'cancelled']);
    expect(nextStatuses('processing')).toEqual(['shipped', 'cancelled']);
    expect(nextStatuses('delivery_failed')).toEqual(['shipped', 'returned']);
  });

  it('has no actions for terminal or unknown states', () => {
    expect(nextStatuses('cancelled')).toEqual([]);
    expect(nextStatuses('returned')).toEqual([]);
    expect(nextStatuses('mystery')).toEqual([]);
  });
});

describe('needsNote', () => {
  it('requires a reason for negative outcomes only', () => {
    expect(needsNote('cancelled')).toBe(true);
    expect(needsNote('on_hold')).toBe(true);
    expect(needsNote('confirmed')).toBe(false);
    expect(needsNote('delivered')).toBe(false);
  });
});

describe('riskTone', () => {
  it('buckets scores', () => {
    expect(riskTone(10)).toContain('green');
    expect(riskTone(45)).toContain('amber');
    expect(riskTone(80)).toContain('red');
  });
});
