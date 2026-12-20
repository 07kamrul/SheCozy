import { describe, expect, it } from 'vitest';

import { normalizeBdMobile } from './order-create.page';

describe('normalizeBdMobile', () => {
  it('accepts local, +880 and Bangla-digit numbers and normalises to 01XXXXXXXXX', () => {
    expect(normalizeBdMobile('01711223344')).toBe('01711223344');
    expect(normalizeBdMobile('+880 1711-223344')).toBe('01711223344');
    expect(normalizeBdMobile('০১৭১১২২৩৩৪৪')).toBe('01711223344');
  });

  it('rejects short, non-mobile or malformed numbers', () => {
    expect(normalizeBdMobile('0171122334')).toBeNull();
    expect(normalizeBdMobile('01211223344')).toBeNull();
    expect(normalizeBdMobile('')).toBeNull();
  });
});
