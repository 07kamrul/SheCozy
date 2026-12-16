import { describe, expect, it } from 'vitest';

import { orderByIds, parseIds, pushRecent, toggleLimited } from './id-list';

describe('id list helpers', () => {
  it('parses only positive integer ids and survives bad JSON', () => {
    expect(parseIds('[1,"2",3.5,-1,4]')).toEqual([1, 4]);
    expect(parseIds('{oops')).toEqual([]);
    expect(parseIds(null)).toEqual([]);
  });

  it('moves a revisited id to the front without duplicating it', () => {
    expect(pushRecent([1, 2, 3], 3, 12)).toEqual([3, 1, 2]);
  });

  it('caps recently viewed at max entries', () => {
    expect(pushRecent([1, 2, 3], 9, 3)).toEqual([9, 1, 2]);
  });

  it('refuses to add beyond the compare limit but allows removal', () => {
    expect(toggleLimited([1, 2, 3, 4], 5, 4)).toEqual({ ids: [1, 2, 3, 4], full: true });
    expect(toggleLimited([1, 2, 3, 4], 2, 4)).toEqual({ ids: [1, 3, 4], full: false });
    expect(toggleLimited([1], 2, 4)).toEqual({ ids: [1, 2], full: false });
  });

  it('orders items by the id list and drops unknown ones', () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(orderByIds(items, [3, 9, 1])).toEqual([{ id: 3 }, { id: 1 }]);
  });
});
