import { describe, expect, it } from 'vitest';

import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it('keeps same-site paths', () => {
    expect(safeReturnUrl('/checkout')).toBe('/checkout');
    expect(safeReturnUrl('/product/soft-bra?x=1')).toBe('/product/soft-bra?x=1');
  });

  it.each([
    undefined,
    null,
    '',
    'https://evil.com',
    '//evil.com',
    '/\\evil.com',
    'javascript:alert(1)',
    '/login',
  ])('falls back to /account for %s', (raw) => {
    expect(safeReturnUrl(raw)).toBe('/account');
  });
});
