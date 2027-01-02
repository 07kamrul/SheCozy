import { filterChips } from './filter-chips';

const NOTHING = {
  size: [],
  color: [],
  brand: [],
  price_min: null,
  price_max: null,
  in_stock: false,
};

describe('filterChips', () => {
  it('has none when nothing is chosen', () => {
    expect(filterChips(NOTHING)).toEqual([]);
  });

  it('gives one chip for each choice, each leaving the others as they were', () => {
    const chosen = { ...NOTHING, size: ['34', '36'], color: ['Maroon'], in_stock: true };

    const chips = filterChips(chosen);

    expect(chips.map((chip) => chip.label)).toEqual(['34', '36', 'Maroon', 'inStock']);
    expect(chips[0].without).toEqual({ ...chosen, size: ['36'] });
    expect(chips[3].without).toEqual({ ...chosen, in_stock: false });
    expect(chosen.size).toEqual(['34', '36']);
  });

  it('says the name of a brand and of a value, not what the address bar holds', () => {
    const facets = {
      brands: [{ slug: 'soft-co', name: 'Soft & Co', count: 2 }],
      attributes: { color: [{ value: 'rose', label: 'Dusty Rose', color_hex: null, count: 1 }] },
    };

    const chips = filterChips({ ...NOTHING, color: ['rose'], brand: ['soft-co'] }, facets);

    expect(chips.map((chip) => chip.label)).toEqual(['Dusty Rose', 'Soft & Co']);
  });

  it('knows the Bangla name of a value that has one', () => {
    const rose = { value: 'rose', label: 'Rose', label_bn: 'গোলাপি', color_hex: null, count: 1 };

    const chips = filterChips(
      { ...NOTHING, color: ['rose', 'old'] },
      { attributes: { color: [rose] } },
    );

    expect(chips.map((chip) => chip.label_bn)).toEqual(['গোলাপি', undefined]);
  });

  it('takes the price range as one choice', () => {
    const chips = filterChips({ ...NOTHING, price_min: 500, price_max: 900 });

    expect(chips).toEqual([{ id: 'price', label: 'price', min: 500, max: 900, without: NOTHING }]);
  });
});
