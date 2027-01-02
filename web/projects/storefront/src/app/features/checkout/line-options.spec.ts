import { CartLine } from '../../core/api.types';
import { alsoChanged, currentOption, optionsOf, swapTarget } from './line-options';

const BANGLA: Readonly<Record<string, string>> = { Rose: 'গোলাপি', Black: 'কালো' };
const option = (id: number, size: string | null, color: string | null, available = 5) => ({
  id,
  label: [size, color].filter(Boolean).join(' / '),
  size,
  color,
  color_bn: BANGLA[color ?? ''],
  price: '650.00',
  available,
  in_stock: available > 0,
});
const LINE = {
  id: 1,
  variant_id: 1,
  sibling_variants: [
    option(1, '34', 'Rose'),
    option(2, '36', 'Black'),
    option(3, '36', 'Rose'),
    option(4, '38', 'Rose', 0),
    option(5, '38', 'Black'),
    option(6, '40', 'Rose', 0),
  ],
} as CartLine;

describe('options of a cart line', () => {
  it('lists every size and colour once', () => {
    expect(optionsOf(LINE, 'size').map(({ en }) => en)).toEqual(['34', '36', '38', '40']);
    expect(optionsOf(LINE, 'color')).toEqual([
      { en: 'Rose', bn: 'গোলাপি' },
      { en: 'Black', bn: 'কালো' },
    ]);
    expect(currentOption(LINE, 'size')).toBe('34');
  });

  it('has none for a line without them', () => {
    const plain = { id: 1, variant_id: 1 } as CartLine;
    expect(optionsOf(plain, 'size')).toEqual([]);
    expect(currentOption(plain, 'size')).toBe('');
    expect(swapTarget(plain, 'size', '36')).toBeUndefined();
  });

  it('keeps the colour when that one is in stock', () => {
    const target = swapTarget(LINE, 'size', '36')!;
    expect(target.id).toBe(3);
    expect(alsoChanged(LINE, 'size', target)).toBeNull();
  });

  it('names the other colour when only that one is in stock', () => {
    const target = swapTarget(LINE, 'size', '38')!;
    expect(target.id).toBe(5);
    expect(alsoChanged(LINE, 'size', target)).toEqual({ en: 'Black', bn: 'কালো' });
  });

  it('still finds a sold out size, so that the shop can say so', () => {
    expect(swapTarget(LINE, 'size', '40')?.id).toBe(6);
  });
});
