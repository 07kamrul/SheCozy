import { describe, expect, it } from 'vitest';

import { NAV, filterNav, resolveQuickSearch, visibleNav } from './nav';

describe('admin nav helpers', () => {
  it('filters sidebar groups by item or group label', () => {
    const all = visibleNav(() => true);
    const filtered = filterNav(all, 'payment');
    expect(filtered.flatMap((g) => g.items).map((i) => i.path)).toContain('/payments');

    const pos = filterNav(all, '(pos)');
    expect(pos.flatMap((g) => g.items).map((i) => i.path)).toEqual(['/orders/new']);
    expect(filterNav(all, '   ')).toHaveLength(NAV.length);
  });

  it('routes global quick search to order detail, orders phone search, or products search', () => {
    expect(resolveQuickSearch('sc100042')).toEqual({ commands: ['/orders', 'SC100042'] });
    expect(resolveQuickSearch('01711223344')).toEqual({
      commands: ['/orders'],
      queryParams: { q: '01711223344' },
    });
    expect(resolveQuickSearch('padded bra')).toEqual({
      commands: ['/products'],
      queryParams: { q: 'padded bra' },
    });
    expect(resolveQuickSearch('  ')).toBeNull();
  });
});
