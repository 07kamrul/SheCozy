import { FacetValue } from '../../core/api.types';

/** The most common values and the chosen ones, in the order they had. */
export function shortList(
  values: readonly FacetValue[],
  limit: number,
  isChosen: (value: FacetValue) => boolean,
): FacetValue[] {
  const common = new Set([...values].sort((a, b) => b.count - a.count).slice(0, limit));
  return values.filter((value) => common.has(value) || isChosen(value));
}
