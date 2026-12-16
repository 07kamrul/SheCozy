import { describe, expect, it } from 'vitest';

import { nextFocusIndex } from './focus-trap';

describe('nextFocusIndex', () => {
  it('moves forward and wraps to the start', () => {
    expect(nextFocusIndex(3, 0, false)).toBe(1);
    expect(nextFocusIndex(3, 2, false)).toBe(0);
  });

  it('moves backward and wraps to the end', () => {
    expect(nextFocusIndex(3, 2, true)).toBe(1);
    expect(nextFocusIndex(3, 0, true)).toBe(2);
  });

  it('enters the trap when focus is outside it', () => {
    expect(nextFocusIndex(3, -1, false)).toBe(0);
    expect(nextFocusIndex(3, -1, true)).toBe(2);
  });

  it('returns -1 when there is nothing focusable', () => {
    expect(nextFocusIndex(0, -1, false)).toBe(-1);
  });
});
