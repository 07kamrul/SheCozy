import { describe, expect, it } from 'vitest';

import { ProductCard } from '../../core/api.types';
import { appendUnique, hasMore } from './load-more';

const card = (id: number) => ({ id }) as ProductCard;

describe('appendUnique', () => {
  it('appends new products in order', () => {
    expect(appendUnique([card(1)], [card(2), card(3)]).map((p) => p.id)).toEqual([1, 2, 3]);
  });

  it('skips products already shown (lists can shift between pages)', () => {
    expect(appendUnique([card(1), card(2)], [card(2), card(3)]).map((p) => p.id)).toEqual([
      1, 2, 3,
    ]);
  });

  it('does not mutate the existing list', () => {
    const existing = [card(1)];
    appendUnique(existing, [card(2)]);
    expect(existing).toHaveLength(1);
  });
});

describe('hasMore', () => {
  it('is true while fewer items are shown than the total', () => {
    expect(hasMore(1, 24, 30)).toBe(true);
  });

  it('is false on the last page', () => {
    expect(hasMore(2, 24, 30)).toBe(false);
    expect(hasMore(1, 24, 24)).toBe(false);
  });
});
