import { Category } from '../../core/api.types';
import { isReturnable } from './returnable';

const category = (name_en: string): Category => ({ name_en }) as Category;

describe('isReturnable', () => {
  // The same rule as the API (returns_service.py), so the page never promises what is refused later.
  it.each([
    [['Bras', 'Lace Bra'], true],
    [['Panty'], false],
    [['Two Piece Set', 'Bra Panty Set'], false],
    [['cotton panty'], false],
    [[], true],
  ])('%s → %s', (names, expected) => {
    expect(isReturnable(names.map(category))).toBe(expected);
  });
});
