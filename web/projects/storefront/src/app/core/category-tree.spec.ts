import { CategoryNode } from './api.types';
import { categoriesNearby, categoryGroups, categoryPath } from './category-tree';

const node = (slug: string, children: CategoryNode[] = []): CategoryNode =>
  ({ id: slug.length, slug, name_en: slug, children }) as unknown as CategoryNode;

const TREE = [
  node('bras', [node('lace-bra'), node('sports-bra', [node('zip-bra')])]),
  node('stocking'),
];
const slugs = (list: readonly { slug: string }[]): string[] => list.map((c) => c.slug);

describe('categoryPath', () => {
  it('leads from the top category to the open one, however deep it is', () => {
    expect(slugs(categoryPath(TREE, 'bras'))).toEqual(['bras']);
    expect(slugs(categoryPath(TREE, 'zip-bra'))).toEqual(['bras', 'sports-bra', 'zip-bra']);
  });

  it('is empty for a category that is not in the menu', () => {
    expect(categoryPath(TREE, 'hidden')).toEqual([]);
  });
});

describe('categoriesNearby', () => {
  it('offers the types of a category', () => {
    expect(slugs(categoriesNearby(TREE, 'bras'))).toEqual(['lace-bra', 'sports-bra']);
  });

  it('offers the types next to it when it has none of its own', () => {
    expect(slugs(categoriesNearby(TREE, 'lace-bra'))).toEqual(['lace-bra', 'sports-bra']);
  });

  it('offers nothing for a top category without types, or an unknown one', () => {
    expect(categoriesNearby(TREE, 'stocking')).toEqual([]);
    expect(categoriesNearby(TREE, 'hidden')).toEqual([]);
  });
});

describe('categoryGroups', () => {
  it('puts categories without types together at the end', () => {
    const groups = categoryGroups([node('stocking'), ...TREE.slice(0, 1), node('tops')]);
    expect(groups.map((g) => [g.of?.slug ?? null, slugs(g.items)])).toEqual([
      ['bras', ['lace-bra', 'sports-bra']],
      [null, ['stocking', 'tops']],
    ]);
  });

  it('has no group for an empty shop', () => {
    expect(categoryGroups([])).toEqual([]);
  });
});
