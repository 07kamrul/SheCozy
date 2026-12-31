import { Category } from '../../core/api.types';
import { isReturnable } from './returnable';

const category = (name_en: string, slug = name_en.toLowerCase().replaceAll(' ', '-')): Category =>
  ({ name_en, slug }) as Category;

describe('isReturnable', () => {
  // The same table as the API's (test_refunds.py), so the page never promises what is refused later.
  it.each([
    ['Panty', 'panty', false],
    ['Panties', 'panties', false],
    ['Cotton Panty', 'cotton-panty', false],
    ['Bra Panty Set', 'bra-panty-set', false],
    ['Bikini Set', 'bikini-set', false],
    ['Cotton Briefs', 'cotton-briefs', false],
    ['Thongs', 'thongs', false],
    ['G-String', 'g-string', false],
    ['See More', 'panty', false],
    ['Push Up Bra', 'push-up-bra', true],
    ['Two Piece Set', 'two-piece-set', true],
    ['Body Suit', 'body-suit', true],
  ])('%s (%s) → %s', (name, slug, expected) => {
    expect(isReturnable([category(name, slug)])).toBe(expected);
  });

  it('refuses a product when any of its categories is refused', () => {
    expect(isReturnable([category('Two Piece Set'), category('Bra Panty Set')])).toBe(false);
    expect(isReturnable([category('Bras'), category('Lace Bra')])).toBe(true);
    expect(isReturnable([])).toBe(true);
  });
});
