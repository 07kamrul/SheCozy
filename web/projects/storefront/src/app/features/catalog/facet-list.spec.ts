import { FacetValue } from '../../core/api.types';
import { shortList } from './facet-list';

const value = (label: string, count: number): FacetValue => ({
  value: label,
  label,
  color_hex: null,
  count,
});
const COLORS = [value('Black', 7), value('Ivory', 2), value('Plum', 9), value('Rose', 5)];
const labels = (values: readonly FacetValue[]): string[] => values.map((v) => v.label);

describe('shortList', () => {
  it('keeps the most common values, in the order they had', () => {
    expect(labels(shortList(COLORS, 2, () => false))).toEqual(['Black', 'Plum']);
  });

  it('never hides a value the shopper has chosen', () => {
    expect(labels(shortList(COLORS, 2, (v) => v.label === 'Ivory'))).toEqual([
      'Black',
      'Ivory',
      'Plum',
    ]);
  });

  it('shows everything when it fits', () => {
    expect(labels(shortList(COLORS, 4, () => false))).toEqual(['Black', 'Ivory', 'Plum', 'Rose']);
  });
});
