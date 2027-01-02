import { describe, expect, it } from 'vitest';

import { Category, ProductDetail } from './api.types';
import { Locale, translate } from './i18n.store';
import {
  Words,
  categorySeoDescription,
  categorySeoTitle,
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
    expect(productSeoTitle(product()).en).toBe('Cotton Everyday Bra – Buy Online in Bangladesh');
    const desc = productSeoDescription(product()).en;
    expect(desc).toContain('Cotton Everyday Bra');
    expect(desc).toContain('৳890');
    expect(desc).toContain('Bangladesh');
    expect(desc).toContain('Discreet');
  });

  it('respects admin-authored seo_title and seo_description', () => {
    const p = product({ seo_title: 'Custom Title', seo_description: 'Custom Desc' });
    expect(productSeoTitle(p).en).toBe('Custom Title');
    expect(productSeoDescription(p).en).toBe('Custom Desc');
  });

  it('describes a product in Bangla for a shopper who reads Bangla', () => {
    const p = product({ name_bn: 'সুতির ব্রা' });
    expect(productSeoTitle(p).bn).toBe('সুতির ব্রা – অনলাইনে কিনুন');
    expect(productSeoDescription(p).bn).toMatch(/সুতির ব্রা, দাম ৳৮৯০। সাইজ: 34B, 36C।/);
    expect(productSeoDescription(p).bn).not.toMatch(/Cash|Price|Sizes/);
  });

  it('shows the words of staff on a Bangla page only when they wrote Bangla', () => {
    const english = product({
      name_bn: 'সুতির ব্রা',
      seo_title: 'Custom Title',
      short_description: 'Soft all day.',
    });
    expect(productSeoTitle(english).bn).toBe('সুতির ব্রা – অনলাইনে কিনুন');
    expect(productSeoDescription(english).en).toContain('Soft all day. Price ৳890');
    expect(productSeoDescription(english).bn).not.toContain('Soft all day');

    const bangla = product({ seo_title: 'নরম সুতির ব্রা', short_description: 'সারা দিন আরাম।' });
    expect(productSeoTitle(bangla)).toEqual({ en: 'নরম সুতির ব্রা', bn: 'নরম সুতির ব্রা' });
    expect(productSeoDescription(bangla).bn).toContain('সারা দিন আরাম। দাম ৳৮৯০।');
  });

  it('prefers the Bangla summary of staff to the English one that the API sends as the description', () => {
    const p = product({
      short_description: 'Soft all day.',
      seo_description: 'Soft all day.',
      short_description_bn: 'সারা দিন আরাম।',
    });
    expect(productSeoDescription(p).en).toBe('Soft all day.');
    expect(productSeoDescription(p).bn).toMatch(/^সারা দিন আরাম। দাম ৳৮৯০।/);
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

  it('shows the Bangla summary that staff wrote, and never an English one on a Bangla page', () => {
    const both = product({ short_description: 'Soft.', short_description_bn: 'নরম।' });
    expect(productFallbackSummary(both, words('en'))).toBe('Soft.');
    expect(productFallbackSummary(both, words('bn'))).toBe('নরম।');
    expect(productSeoDescription(both).bn).toContain('নরম।');

    const english = product({ short_description: 'Soft.' });
    expect(productFallbackSummary(english, words('bn'))).not.toContain('Soft.');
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
      name_bn: 'নাইটওয়্যার',
      description: null,
      seo_description: null,
    } as Category;
    expect(categorySeoTitle(cat)).toEqual({ en: 'Nightwear', bn: 'নাইটওয়্যার' });
    expect(categorySeoDescription(cat).en).toContain('Shop Nightwear online in Bangladesh');
    expect(categorySeoDescription(cat).bn).toContain('নাইটওয়্যার');
    expect(categorySeoDescription(cat).bn).not.toMatch(/Nightwear|Shop/);
    expect(collectionSeoDescription('Eid Edit').en).toContain('Eid Edit');
    expect(collectionSeoDescription('Eid Edit').bn).toContain('Eid Edit');
  });

  it('uses what staff wrote about a category', () => {
    const cat = {
      slug: 'nightwear',
      name_en: 'Nightwear',
      name_bn: 'নাইটওয়্যার',
      description: 'রাতের আরাম।',
      seo_title: 'Nightwear for Women',
    } as Category;
    expect(categorySeoTitle(cat)).toEqual({ en: 'Nightwear for Women', bn: 'নাইটওয়্যার' });
    expect(categorySeoDescription(cat)).toEqual({ en: 'রাতের আরাম।', bn: 'রাতের আরাম।' });
  });
});
