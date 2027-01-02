import { Facets } from '../../core/api.types';
import type { FilterKey, FilterSelection } from './filters-panel';

export interface FilterChip {
  id: string;
  /** The words of the chosen value, or `inStock` and `price` for the two that the page words itself. */
  label: string;
  label_bn?: string | null;
  min?: number | null;
  max?: number | null;
  /** The selection once this chip is taken off. */
  without: FilterSelection;
}

const LISTS = ['size', 'color', 'brand'] as const;

/** The address bar holds the value or the slug; the facets have the words for it. */
function wordsOf(
  key: FilterKey,
  value: string,
  facets: Facets | null,
): Pick<FilterChip, 'label' | 'label_bn'> {
  if (key === 'brand')
    return { label: facets?.brands?.find((brand) => brand.slug === value)?.name ?? value };
  const named = facets?.attributes?.[key]?.find((entry) => entry.value === value);
  return { label: named?.label ?? value, label_bn: named?.label_bn };
}

export function filterChips(chosen: FilterSelection, facets: Facets | null = null): FilterChip[] {
  const chips: FilterChip[] = LISTS.flatMap((key) =>
    chosen[key].map((value) => ({
      id: `${key}:${value}`,
      ...wordsOf(key, value, facets),
      without: { ...chosen, [key]: chosen[key].filter((other) => other !== value) },
    })),
  );
  const { price_min: min, price_max: max } = chosen;
  if (min !== null || max !== null) {
    const without = { ...chosen, price_min: null, price_max: null };
    chips.push({ id: 'price', label: 'price', min, max, without });
  }
  if (chosen.in_stock) {
    chips.push({ id: 'in_stock', label: 'inStock', without: { ...chosen, in_stock: false } });
  }
  return chips;
}
