import { describe, expect, it } from 'vitest';

import { NAV } from '../../layout/nav';
import { resourceByKey } from './resources';

const optionValues = (resource: string, field: string): string[] =>
  resourceByKey(resource)
    ?.fields.find((f) => f.key === field)
    ?.options?.map((o) => o.value) ?? [];

describe('resource configs', () => {
  it('offers the home_side banner placement', () => {
    expect(optionValues('banners', 'placement')).toContain('home_side');
  });

  it('offers the more_to_love home section type', () => {
    expect(optionValues('home-sections', 'type')).toContain('more_to_love');
  });

  it('asks for the texts of a blog post in both languages', () => {
    const keys = resourceByKey('blog-posts')?.fields.map(({ key }) => key);
    for (const key of ['title', 'excerpt', 'content_html'])
      expect(keys).toEqual(expect.arrayContaining([key, `${key}_bn`]));
  });

  it('starts a new size chart with room for its Bangla texts', () => {
    const chart = resourceByKey('size-charts')?.fields.find(({ key }) => key === 'content');
    const { name_bn, words_bn, tabs } = JSON.parse(chart?.initial ?? '');

    expect(name_bn).toBeTruthy();
    for (const tab of tabs) {
      expect(tab.title_bn).toBeTruthy();
      expect(tab.columns_bn).toHaveLength(tab.columns.length);
      const cells: string[] = tab.rows.flatMap(([, ...measures]: string[]) => measures);
      expect(cells.every((cell) => cell.includes('"'))).toBe(true);
    }
    expect(Object.keys(words_bn)).toEqual([tabs[0].rows.at(-1)[0]]);
    for (const key of ['name_bn', 'title_bn', 'columns_bn', 'words_bn', 'note_bn'])
      expect(chart?.help).toContain(key);
  });

  it('defines attribute definitions CRUD against the API schema', () => {
    // Act
    const cfg = resourceByKey('attribute-defs');
    // Assert
    expect(cfg?.endpoint).toBe('/admin/attribute-defs');
    expect(cfg?.writePermission).toBe('catalog.write');
    expect(cfg?.fields.find((f) => f.key === 'code')?.createOnly).toBe(true);
    expect(optionValues('attribute-defs', 'display')).toEqual(['button', 'swatch']);
  });
});

describe('navigation', () => {
  const paths = NAV.flatMap((g) => g.items.map((i) => [g.label, i.path, i.permission]));

  it.each([
    ['Engagement', '/questions', 'reviews.moderate'],
    ['Engagement', '/affiliates', 'marketing.read'],
    ['Engagement', '/newsletter', 'marketing.read'],
    ['Engagement', '/notifications', 'notifications.send'],
    ['System', '/audit-log', 'audit.read'],
    ['System', '/search-index', 'products.write'],
    ['Catalog', '/attributes', 'products.read'],
  ])('%s group links %s gated by %s', (group, path, permission) => {
    expect(paths).toContainEqual([group, path, permission]);
  });
});
