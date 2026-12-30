import { describe, expect, it } from 'vitest';

import { ProductListItem, ProductListVariant } from '../../core/admin.types';
import {
  addPhotos,
  countList,
  photosToUpload,
  sentPhotos,
  summarize,
} from './product-upload.logic';

const photo = (name: string, content = name): File =>
  new File([content], name, { type: 'image/jpeg' });

const variant = (changes: Partial<ProductListVariant> = {}): ProductListVariant => ({
  size: '34B',
  color: 'Black',
  price: '650',
  compare_at_price: null,
  stock: 5,
  ...changes,
});

const product = (changes: Partial<ProductListItem> = {}): ProductListItem => ({
  row: 2,
  id: null,
  name: 'Lace Bra',
  category: 'Bras',
  photos: [],
  variants: [variant()],
  ...changes,
});

describe('addPhotos', () => {
  it('keeps earlier photos and replaces one with the same name', () => {
    const [first, second, newer] = [photo('a.jpg'), photo('b.jpg'), photo('a.jpg', 'retouched')];

    expect(addPhotos([first, second], [newer, photo('c.jpg')]).map((file) => file.name)).toEqual([
      'a.jpg',
      'b.jpg',
      'c.jpg',
    ]);
    expect(addPhotos([first, second], [newer])).toContain(newer);
    expect(addPhotos([first, second], [newer])).not.toContain(first);
  });
});

describe('photosToUpload', () => {
  const [front, back, other] = [photo('front.jpg'), photo('back.jpg'), photo('other.jpg')];

  it('takes only photos that a product uses and that are not uploaded yet', () => {
    const products = [
      product({ photos: ['front.jpg', 'back.jpg'] }),
      product({ photos: ['front.jpg'] }),
    ];

    expect(
      photosToUpload(products, [front, back, other], new Map([[back, '/media/b.webp']])),
    ).toEqual([front]);
  });
});

describe('sentPhotos', () => {
  it('names every chosen photo, with its address once it is uploaded', () => {
    const [front, back] = [photo('front.jpg'), photo('back.jpg')];

    expect(sentPhotos([front, back], new Map([[front, '/media/f.webp']]))).toEqual({
      'front.jpg': '/media/f.webp',
      'back.jpg': null,
    });
  });
});

describe('countList', () => {
  it('counts products, sizes and colours, pieces and photos', () => {
    const products = [
      product({
        photos: ['a.jpg', 'b.jpg'],
        variants: [variant(), variant({ size: '36B', stock: 2 })],
      }),
      product({ photos: ['b.jpg'] }),
    ];

    expect(countList(products)).toBe(
      '2 products, 3 sizes and colours, 12 pieces in stock, 2 photos',
    );
  });

  it('uses the singular for one', () => {
    expect(countList([product({ photos: ['a.jpg'], variants: [variant({ stock: 1 })] })])).toBe(
      '1 product, 1 size or colour, 1 piece in stock, 1 photo',
    );
  });
});

describe('summarize', () => {
  it('lists sizes and colours once, with the price range and the total stock', () => {
    const variants = [
      variant(),
      variant({ color: 'Nude', price: '1250.50', stock: 0 }),
      variant({ size: '36B', price: '700', stock: 3 }),
    ];

    expect(summarize(product({ variants }))).toEqual({
      sizes: '34B, 36B',
      colors: 'Black, Nude',
      priceMin: 650,
      priceMax: 1250.5,
      stock: 8,
    });
  });

  it('leaves sizes and colours empty when the product has none', () => {
    const summary = summarize(product({ variants: [variant({ size: null, color: null })] }));

    expect([summary.sizes, summary.colors]).toEqual(['', '']);
  });
});
