import { of } from 'rxjs';

import { ProductDetail } from '../../core/api.types';
import { findQuickAreas, withQty, withVariant } from './quick-order';

const PRODUCT = {
  slug: 'bra',
  name_en: 'Lace Bra',
  name_bn: 'লেইস ব্রা',
  images: [],
  variants: [
    { id: 5, label: '34B / Rose', label_bn: '34B / গোলাপি', price: '650.00', available: 3 },
  ],
} as unknown as ProductDetail;

const place = (id: number, name_en: string) => ({ id, name_en, name_bn: name_en });

describe('1-click order lines', () => {
  it('adds a variant once and then counts it up to what is in stock', () => {
    let list = withVariant([], PRODUCT, 5);
    expect(list).toEqual([expect.objectContaining({ variantId: 5, qty: 1, unitPrice: 650 })]);
    for (let i = 0; i < 5; i++) list = withVariant(list, PRODUCT, 5);
    expect(list.map((item) => item.qty)).toEqual([3]);
  });

  it('keeps the names in both languages, as the shopper can still change it', () => {
    const [line] = withVariant([], PRODUCT, 5);
    expect(line.product).toEqual({ en: 'Lace Bra', bn: 'লেইস ব্রা' });
    expect(line.option).toEqual({ en: '34B / Rose', bn: '34B / গোলাপি' });
  });

  it('falls back to the English name when there is no other', () => {
    const [line] = withVariant([], { ...PRODUCT, name_bn: null }, 5);
    expect(line.product).toEqual({ en: 'Lace Bra', bn: 'Lace Bra' });
  });

  it('ignores a variant the product does not have', () => {
    expect(withVariant([], PRODUCT, 9)).toEqual([]);
  });

  it('keeps the quantity between one and what is in stock', () => {
    const list = withVariant([], PRODUCT, 5);
    expect(withQty(list, 5, 0)[0].qty).toBe(1);
    expect(withQty(list, 5, 9)[0].qty).toBe(3);
    expect(list[0].qty).toBe(1);
  });
});

describe('findQuickAreas', () => {
  const locations = (districts: Record<number, ReturnType<typeof place>[]>) => ({
    divisions: () => of([place(1, 'Dhaka'), place(2, 'Sylhet')]),
    districts: (id: number) => of(districts[id]),
    areas: (id: number) =>
      of(id === 30 ? [] : [{ ...place(id * 10, 'Area'), shipping_zone_id: 1 }]),
  });

  it('takes an area of Dhaka and one of a district further away', async () => {
    const found = await findQuickAreas(
      locations({ 1: [place(11, 'Gazipur'), place(12, 'Dhaka'), place(13, 'Tangail')] }),
    );
    expect(found).toEqual({ inside_dhaka: 120, outside_dhaka: 130 });
  });

  it('looks in another division when Dhaka has no district further away', async () => {
    const found = await findQuickAreas(
      locations({ 1: [place(12, 'Dhaka')], 2: [place(30, 'Empty'), place(31, 'Sylhet')] }),
    );
    expect(found).toEqual({ inside_dhaka: 120, outside_dhaka: 310 });
  });

  it('has no area outside Dhaka when none is listed there', async () => {
    const found = await findQuickAreas(
      locations({ 1: [place(12, 'Dhaka')], 2: [place(30, 'Empty')] }),
    );
    expect(found).toEqual({ inside_dhaka: 120, outside_dhaka: null });
  });
});
