import { describe, expect, it } from 'vitest';

import { CategoryNode } from '../../core/api.types';
import { buildTopCategoryTiles, formatClock } from './home-helpers';

const node = (id: number, slug: string, children: CategoryNode[] = []): CategoryNode => ({
  id,
  parent_id: null,
  slug,
  name_en: slug,
  name_bn: null,
  description: null,
  image_url: null,
  icon_url: null,
  is_featured: true,
  seo_title: null,
  seo_description: null,
  children,
});

describe('formatClock', () => {
  it('formats 12-hour clock with zero-padded hours, minutes, seconds and AM/PM', () => {
    expect(formatClock(new Date(2026, 0, 1, 0, 5, 9))).toEqual({
      hm: '12:05',
      ampm: 'AM',
      sec: ':09',
    });
    expect(formatClock(new Date(2026, 0, 1, 21, 35, 15))).toEqual({
      hm: '09:35',
      ampm: 'PM',
      sec: ':15',
    });
  });
});

describe('buildTopCategoryTiles', () => {
  it('flattens bra subtypes into top tiles and keeps Bra Panty Set as its own tile up to 18 items', () => {
    const roots = [
      node(1, 'all-type-bra', [node(11, 'padded-bra'), node(12, 'push-up-bra')]),
      node(2, 'bra-panty-set'),
      node(3, 'panty', [node(31, 'cotton-panty')]),
    ];
    expect(buildTopCategoryTiles(roots).map((c) => c.slug)).toEqual([
      'padded-bra',
      'push-up-bra',
      'bra-panty-set',
      'panty',
    ]);
  });
});
