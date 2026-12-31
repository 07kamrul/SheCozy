import { formatTaka } from '@shecozy/core/format';
import { Kpi } from '../../core/admin.types';

export interface Bar {
  label: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  showLabel: boolean;
}

const LABEL_SPACE = 14;
const GAP_RATIO = 0.25;
const MAX_LABELS = 10;

/** Scale points into SVG bar geometry; the tallest bar fills the plot height. */
export function buildBars(
  points: { label: string; value: number; title: string }[],
  width: number,
  height: number,
): Bar[] {
  if (points.length === 0) return [];
  const plot = height - LABEL_SPACE;
  const max = Math.max(...points.map((p) => p.value), 1);
  const slot = width / points.length;
  const barWidth = slot * (1 - GAP_RATIO);
  const labelEvery = Math.ceil(points.length / MAX_LABELS);
  return points.map((p, i) => {
    const h = Math.max(0, (p.value / max) * plot);
    return {
      label: p.label,
      title: p.title,
      x: i * slot + (slot - barWidth) / 2,
      y: plot - h,
      width: barWidth,
      height: h,
      showLabel: i % labelEvery === 0,
    };
  });
}

const MONEY_HINTS = ['revenue', 'total', 'sales', 'aov', 'value', 'amount', 'profit', 'cogs'];

const NO_VALUE = '—';

/** "booked_total" → {label: "Booked total", value: "৳12,300"}; counts stay plain, rates arrive as percentages. */
export function formatKpi(key: string, kpi: Kpi): { key: string; label: string; value: string } {
  const label = key.charAt(0).toUpperCase() + key.slice(1).replaceAll('_', ' ');
  return { key, label, value: formatKpiValue(key, kpi.value) };
}

function formatKpiValue(key: string, value: Kpi['value']): string {
  if (value === null) return NO_VALUE;
  if (key.includes('rate') || key.includes('pct')) return `${Number(value).toFixed(1)}%`;
  return MONEY_HINTS.some((hint) => key.includes(hint)) ? formatTaka(value) : String(value);
}
