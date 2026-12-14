import { describe, expect, it } from 'vitest';

import { buildBars, formatKpi } from './dashboard.logic';

describe('buildBars', () => {
  it('returns nothing for an empty series', () => {
    expect(buildBars([], 100, 100)).toEqual([]);
  });

  it('scales the tallest bar to the plot height and keeps others proportional', () => {
    const bars = buildBars(
      [
        { label: 'a', value: 50, title: '' },
        { label: 'b', value: 100, title: '' },
      ],
      200,
      114,
    );
    expect(bars[1].height).toBe(100);
    expect(bars[0].height).toBe(50);
    expect(bars[0].y + bars[0].height).toBe(100);
    expect(bars[1].x).toBeGreaterThan(bars[0].x);
  });

  it('handles an all-zero series without dividing by zero', () => {
    expect(buildBars([{ label: 'a', value: 0, title: '' }], 100, 100)[0].height).toBe(0);
  });
});

describe('formatKpi', () => {
  it('formats money, rates and counts', () => {
    expect(formatKpi('revenue', '12300.00')).toEqual({
      key: 'revenue',
      label: 'Revenue',
      value: '৳12,300',
    });
    expect(formatKpi('cancel_rate', 0.125).value).toBe('12.5%');
    expect(formatKpi('orders', 7)).toEqual({ key: 'orders', label: 'Orders', value: '7' });
  });
});
