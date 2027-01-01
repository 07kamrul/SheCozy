import { describe, expect, it } from 'vitest';

import { Category, ProductDetail } from './api.types';
import { Locale, translate } from './i18n.store';
import {
  Words,
  categorySeoDescription,
  collectionSeoDescription,
  productFallbackSummary,
  productSeoDescription,
  productSeoTitle,
  productSpecs,
} from './seo-copy';

const product = (over: Partial<ProductDetail> = {}): ProductDetail =>
  ({
    slug: 'cotton-bra',
    name_en: 'Cotton Everyday Bra',
    short_description: null,
    description_html: null,
    seo_title: null,
    seo_description: null,
    brand: { slug: 'shecozy', name: 'SheCozy' },
    categories: [{ slug: 'bras', name_en: 'Bras' }],
    attributes: [
      {
        name_en: 'Size',
        values: [{ label_en: '34B' }, { label_en: '36C' }],
      },
      {
        name_en: 'Color',
        values: [{ label_en: 'Blush' }],
      },
    ],
    variants: [{ sku: 'SC-BRA-01' }],
    price_min: '890.00',
    price_max: '890.00',
    in_stock: true,
    ...over,
  }) as unknown as ProductDetail;

const words = (locale: Locale): Words => ({
  t: (key, params) => translate(locale, key, { store: 'SheCozy', ...params }),
  pick: (en, bn) => (locale === 'bn' && bn ? bn : en),
  storeName: () => 'SheCozy',
});

describe('seo-copy', () => {
  it('generates keyword-rich product title and description fallbacks', () => {
    expect(productSeoTitle(product())).toBe('Cotton Everyday Bra – Buy Online in Bangladesh');
    const desc = productSeoDescription(product());
    expect(desc).toContain('Cotton Everyday Bra');
    expect(desc).toContain('৳890');
    expect(desc).toContain('Bangladesh');
    expect(desc).toContain('Discreet');
  });

  it('respects admin-authored seo_title and seo_description', () => {
    const p = product({ seo_title: 'Custom Title', seo_description: 'Custom Desc' });
    expect(productSeoTitle(p)).toBe('Custom Title');
    expect(productSeoDescription(p)).toBe('Custom Desc');
  });

  it('builds structured product specs and fallback summary', () => {
    const specs = productSpecs(product(), words('en'));
    expect(specs.find((r) => r.label === 'Category')?.value).toBe('Bras');
    expect(specs.find((r) => r.label === 'Available Sizes')?.value).toBe('34B, 36C');
    expect(specs.find((r) => r.label === 'SKU')?.value).toBe('SC-BRA-01');
    expect(specs.find((r) => r.label === 'Packaging')?.value).toContain('Discreet');

    const summary = productFallbackSummary(product(), words('en'));
    expect(summary).toContain('Cotton Everyday Bra');
    expect(summary).toContain('34B, 36C');
    expect(summary).toContain('Cash on Delivery');
  });

  it('writes the specs and the fallback summary in Bangla on Bangla pages', () => {
    const p = product({
      name_bn: 'সুতির ব্রা',
      categories: [{ slug: 'bras', name_en: 'Bras', name_bn: 'ব্রা' }] as Category[],
    });
    const specs = productSpecs(p, words('bn'));
    expect(specs.find((r) => r.label === 'ক্যাটাগরি')?.value).toBe('ব্রা');
    expect(specs.map((r) => r.label).join(' ')).not.toMatch(/[a-z]/i);
    const summary = productFallbackSummary(p, words('bn'));
    expect(summary).toContain('সুতির ব্রা');
    expect(summary).not.toContain('Cash on Delivery');
  });

  it('leaves out what a product does not have', () => {
    const bare = product({ categories: [], attributes: [], variants: [], brand: null });
    expect(productSpecs(bare, words('en')).map((r) => r.label)).toEqual([
      'Brand',
      'Packaging',
      'Delivery',
    ]);
    expect(productFallbackSummary(bare, words('en'))).not.toContain('collection');
  });

  it('generates category and collection descriptions', () => {
    const cat = {
      slug: 'nightwear',
      name_en: 'Nightwear',
      description: null,
      seo_description: null,
    } as Category;
    expect(categorySeoDescription(cat)).toContain('Shop Nightwear online in Bangladesh');
    expect(collectionSeoDescription('Eid Edit')).toContain('Eid Edit');
  });
});
