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
    ['Catalog', '/r/attribute-defs', 'products.read'],
  ])('%s group links %s gated by %s', (group, path, permission) => {
    expect(paths).toContainEqual([group, path, permission]);
  });
});
