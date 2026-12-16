import { describe, expect, it } from 'vitest';

import { parseRefCode } from './affiliate-ref';

describe('parseRefCode', () => {
  it('accepts short alphanumeric affiliate codes', () => {
    expect(parseRefCode(' AB12cd ')).toBe('AB12cd');
  });

  it('rejects empty, oversized and unsafe values', () => {
    expect(parseRefCode(null)).toBeNull();
    expect(parseRefCode('x')).toBeNull();
    expect(parseRefCode('a'.repeat(21))).toBeNull();
    expect(parseRefCode('<script>')).toBeNull();
  });
});
