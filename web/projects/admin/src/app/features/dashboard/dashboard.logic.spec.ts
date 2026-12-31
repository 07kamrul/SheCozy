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
  const kpi = (value: string | number | null) => ({ value, previous: null, change_pct: null });

  it('formats money and counts', () => {
    expect(formatKpi('revenue', kpi('12300.00'))).toEqual({
      key: 'revenue',
      label: 'Revenue',
      value: '৳12,300',
    });
    expect(formatKpi('orders', kpi(7))).toEqual({ key: 'orders', label: 'Orders', value: '7' });
  });

  it('shows rates as the percentages the API sends, also below one percent', () => {
    expect(formatKpi('delivered_rate', kpi(66.7)).value).toBe('66.7%');
    expect(formatKpi('refusal_rate', kpi(0.8)).value).toBe('0.8%');
  });

  it('shows a dash when there is nothing to measure yet', () => {
    expect(formatKpi('delivered_rate', kpi(null)).value).toBe('—');
  });
});
