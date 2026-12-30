import { describe, expect, it } from 'vitest';

import { ProductAttribute, Variant } from '../../core/api.types';
import { initialSelection, isValueAvailable, matchVariant, photosFor } from './variant-picker';

const value = (id: number, label: string) => ({
  id,
  value: label,
  label_en: label,
  label_bn: null,
  color_hex: null,
});
const size = {
  id: 1,
  code: 'size',
  name_en: 'Size',
  display: 'button',
  values: [value(10, '34'), value(11, '36')],
} as ProductAttribute;
const color = {
  id: 2,
  code: 'color',
  name_en: 'Color',
  display: 'swatch',
  values: [value(20, 'Black'), value(21, 'Nude')],
} as ProductAttribute;
const variant = (id: number, valueIds: number[], inStock: boolean): Variant => ({
  id,
  sku: `SKU-${id}`,
  label: '',
  price: '650',
  compare_at_price: null,
  available: inStock ? 5 : 0,
  in_stock: inStock,
  value_ids: valueIds,
});
const variants = [
  variant(1, [10, 20], true),
  variant(2, [11, 20], false),
  variant(3, [10, 21], true),
];

describe('matchVariant', () => {
  it('returns the variant containing every selected value', () => {
    expect(matchVariant([size, color], variants, { 1: 10, 2: 21 })?.id).toBe(3);
  });
  it('returns null while the selection is incomplete', () => {
    expect(matchVariant([size, color], variants, { 1: 10 })).toBeNull();
  });
  it('returns null when no variant has that combination', () => {
    expect(matchVariant([size, color], variants, { 1: 11, 2: 21 })).toBeNull();
  });
});

describe('isValueAvailable', () => {
  it('marks a size unavailable when its only variant with the chosen color is out of stock', () => {
    expect(isValueAvailable(1, 11, variants, { 2: 20 })).toBe(false);
    expect(isValueAvailable(1, 10, variants, { 2: 20 })).toBe(true);
  });
  it('ignores the attribute being evaluated', () => {
    expect(isValueAvailable(1, 10, variants, { 1: 11, 2: 21 })).toBe(true);
  });
});

describe('initialSelection', () => {
  it('preselects the first in-stock value for single-attribute products', () => {
    expect(initialSelection([size], [variant(5, [10], false), variant(6, [11], true)])).toEqual({
      1: 11,
    });
  });
  it('preselects attributes that have exactly one value', () => {
    const oneColor = { ...color, values: [color.values[0]] };
    expect(initialSelection([size, oneColor], variants)).toEqual({ 2: 20 });
  });
});

describe('photosFor', () => {
  const photo = (id: number, color_value_id: number | null) => ({
    id,
    url: `/media/${id}.webp`,
    alt: null,
    color_value_id,
  });
  const photos = [photo(1, 20), photo(2, null), photo(3, 21), photo(4, 21)];

  it('puts the photos of the chosen colour first and keeps the others behind them', () => {
    expect(photosFor(photos, { 2: 21 }).map((p) => p.id)).toEqual([3, 4, 1, 2]);
  });

  it('keeps the order while no colour is chosen', () => {
    expect(photosFor(photos, { 1: 10 })).toEqual(photos);
  });
});
