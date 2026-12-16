import { describe, expect, it } from 'vitest';

import { parseRemittance } from '../shipments/shipments.page';
import { groupPermissions } from '../staff/staff.page';
import { parseSettingValue } from '../settings/settings.page';
import {
  EMPTY_PRODUCT_FORM,
  ProductForm,
  combinationCount,
  formToInput,
  moveItem,
  validateProduct,
} from './product-form.logic';

const valid: ProductForm = { ...EMPTY_PRODUCT_FORM, name_en: 'Lace Bra', primary_category_id: '3' };

describe('validateProduct', () => {
  it('accepts a minimal draft', () => {
    expect(validateProduct(valid)).toEqual({});
  });

  it('requires name and main category', () => {
    const errors = validateProduct(EMPTY_PRODUCT_FORM);
    expect(errors.name_en).toBeDefined();
    expect(errors.primary_category_id).toBeDefined();
  });

  it('rejects malformed slugs', () => {
    expect(validateProduct({ ...valid, slug: 'Bad Slug' }).slug).toBeDefined();
    expect(validateProduct({ ...valid, slug: 'good-slug-2' }).slug).toBeUndefined();
  });

  it('blocks publishing without images', () => {
    expect(validateProduct({ ...valid, status: 'active' }).images).toBeDefined();
    expect(
      validateProduct({
        ...valid,
        status: 'active',
        images: [{ url: 'https://x/a.jpg', alt: null, color_value_id: null }],
      }).images,
    ).toBeUndefined();
  });

  it('limits SEO description to 300 chars', () => {
    expect(
      validateProduct({ ...valid, seo_description: 'x'.repeat(301) }).seo_description,
    ).toBeDefined();
  });
});

describe('formToInput', () => {
  it('puts primary category first, dedupes it, normalises tags and empties', () => {
    const input = formToInput({
      ...valid,
      category_ids: [3, 7],
      tags: ' New, EID ,, ',
      name_bn: '  ',
      brand_id: '',
    });
    expect(input.category_ids).toEqual([3, 7]);
    expect(input.tags).toEqual(['new', 'eid']);
    expect(input.name_bn).toBeNull();
    expect(input.brand_id).toBeNull();
  });
});

describe('combinationCount', () => {
  it('multiplies non-empty selections', () => {
    expect(combinationCount({ '1': [1, 2, 3], '2': [4, 5], '3': [] })).toBe(6);
    expect(combinationCount({})).toBe(0);
  });
});

describe('moveItem', () => {
  it('moves without mutating and ignores out-of-range targets', () => {
    const list = ['a', 'b', 'c'];
    expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(list, 0, -1)).toEqual(list);
    expect(list).toEqual(['a', 'b', 'c']);
  });
});

describe('parseRemittance', () => {
  it('parses lines and reports bad line numbers', () => {
    const { lines, errors } = parseRemittance('C1, 1200, ref1\n\nC2,abc\nC3, 500');
    expect(lines).toEqual([
      { consignment_id: 'C1', amount: 1200, reference: 'ref1' },
      { consignment_id: 'C3', amount: 500, reference: null },
    ]);
    expect(errors).toEqual([3]);
  });
});

describe('groupPermissions', () => {
  it('groups by prefix, sorted', () => {
    expect(groupPermissions(['orders.write', 'catalog.write', 'orders.read'])).toEqual([
      { group: 'catalog', codes: ['catalog.write'] },
      { group: 'orders', codes: ['orders.write', 'orders.read'] },
    ]);
  });
});

describe('parseSettingValue', () => {
  it('parses JSON and flags invalid input', () => {
    expect(parseSettingValue('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseSettingValue('{bad')).toEqual({ ok: false });
  });
});

describe('product video_url', () => {
  it('accepts blank or https video links', () => {
    expect(validateProduct({ ...valid, video_url: '' }).video_url).toBeUndefined();
    expect(
      validateProduct({ ...valid, video_url: 'https://youtu.be/abc' }).video_url,
    ).toBeUndefined();
  });

  it('rejects non-https video links', () => {
    expect(validateProduct({ ...valid, video_url: 'http://youtu.be/abc' }).video_url).toBeDefined();
    expect(validateProduct({ ...valid, video_url: 'youtube.com/x' }).video_url).toBeDefined();
  });

  it('sends a trimmed url or null', () => {
    expect(formToInput({ ...valid, video_url: ' https://youtu.be/abc ' }).video_url).toBe(
      'https://youtu.be/abc',
    );
    expect(formToInput({ ...valid, video_url: '  ' }).video_url).toBeNull();
  });
});
