import { describe, expect, it } from 'vitest';

import { RequestGate } from './request-gate';

describe('RequestGate', () => {
  it('treats the latest request as current', () => {
    const gate = new RequestGate();
    const a = gate.begin();
    expect(gate.isCurrent(a)).toBe(true);
    const b = gate.begin();
    expect(gate.isCurrent(a)).toBe(false);
    expect(gate.isCurrent(b)).toBe(true);
  });

  it('invalidates in-flight requests', () => {
    const gate = new RequestGate();
    const a = gate.begin();
    gate.invalidate();
    expect(gate.isCurrent(a)).toBe(false);
  });
});
