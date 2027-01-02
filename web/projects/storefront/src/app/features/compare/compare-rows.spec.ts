import { describe, expect, it } from 'vitest';

import { ProductDetail } from '../../core/api.types';
import { attributeLabels } from './compare-rows';

const product = {
  attributes: [
    { code: 'size', values: [{ label_en: 'S' }, { label_en: 'M' }] },
    { code: 'color', values: [] },
  ],
} as unknown as ProductDetail;

describe('attributeLabels', () => {
  it('joins value labels of the attribute', () => {
    expect(attributeLabels(product, 'size')).toBe('S, M');
  });

  it('takes the words of the language that is picked', () => {
    const colours = {
      attributes: [{ code: 'color', values: [{ label_en: 'Black', label_bn: 'কালো' }] }],
    } as unknown as ProductDetail;
    expect(attributeLabels(colours, 'color', (en, bn) => bn || en)).toBe('কালো');
  });

  it('shows a dash when the attribute is empty or missing', () => {
    expect(attributeLabels(product, 'color')).toBe('–');
    expect(attributeLabels(product, 'material')).toBe('–');
  });
});
