import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FacetValue, Facets } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { FilterSelection, FiltersPanelComponent } from './filters-panel';

const EMPTY: FilterSelection = {
  size: [],
  color: [],
  brand: [],
  price_min: null,
  price_max: null,
  in_stock: false,
};
const value = (label: string, count = 1): FacetValue => ({
  value: label,
  label,
  color_hex: null,
  count,
});
const FACETS: Facets = {
  attributes: {
    color: [value('Black', 7), value('Rose', 3)],
    size: [value('36B'), value('Free Size'), value('34B'), value('M')],
  },
  brands: [{ slug: 'lune', name: 'Lune', count: 4 }],
  price: { min: '220.00', max: '1790.00' },
};

describe('FiltersPanelComponent', () => {
  let fixture: ComponentFixture<FiltersPanelComponent>;
  let changes: FilterSelection[];
  let cleared: number;

  function create(facets: Facets | null, selection: FilterSelection = EMPTY): void {
    fixture = TestBed.createComponent(FiltersPanelComponent);
    changes = [];
    cleared = 0;
    fixture.componentInstance.changed.subscribe((next) => changes.push(next));
    fixture.componentInstance.clear.subscribe(() => (cleared += 1));
    fixture.componentRef.setInput('facets', facets);
    fixture.componentRef.setInput('selection', selection);
    fixture.detectChanges();
  }

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const group = (title: string): HTMLElement =>
    [...host().querySelectorAll('fieldset')].find((f) =>
      f.querySelector('legend')?.textContent?.includes(title),
    )!;
  const names = (root: HTMLElement): (string | undefined)[] =>
    [...root.querySelectorAll('button[aria-pressed]')].map((b) =>
      b.textContent
        ?.trim()
        .split(/\s+\d+$/)[0]
        .trim(),
    );
  const button = (text: string): HTMLButtonElement =>
    [...host().querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;

  it('lists sizes first, from small to large', () => {
    create(FACETS);
    const titles = [...host().querySelectorAll('legend')].map((l) => l.textContent?.trim());
    expect(titles).toEqual(['Size', 'Color', 'Brand', 'Price']);
    expect(names(group('Size'))).toEqual(['34B', '36B', 'M', 'Free Size']);
  });

  it('folds a long list and opens it on request', () => {
    const colors = Array.from({ length: 30 }, (_, i) => value(`Color ${i + 1}`, i));
    create({ attributes: { color: colors } }, { ...EMPTY, color: ['Color 1'] });
    expect(names(group('Color'))).toHaveLength(13); // twelve common ones and the chosen one
    expect(names(group('Color'))).toContain('Color 1');

    button('Show all (30)').click();
    fixture.detectChanges();
    expect(names(group('Color'))).toHaveLength(30);

    button('Show fewer').click();
    fixture.detectChanges();
    expect(names(group('Color'))).toHaveLength(13);
  });

  it('adds and removes a value without touching the other filters', () => {
    create(FACETS, { ...EMPTY, size: ['34B'], in_stock: true });
    const [first, second] = group('Size').querySelectorAll<HTMLButtonElement>('button');
    expect(first.getAttribute('aria-pressed')).toBe('true');
    first.click();
    second.click();
    expect(changes).toEqual([
      { ...EMPTY, size: [], in_stock: true },
      { ...EMPTY, size: ['34B', '36B'], in_stock: true },
    ]);
  });

  it('swaps a price range that was entered the wrong way round', () => {
    create(FACETS);
    const [min, max] = host().querySelectorAll<HTMLInputElement>('input[type="number"]');
    min.value = '900';
    max.value = '300';
    host()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    expect(changes).toEqual([{ ...EMPTY, price_min: 300, price_max: 900 }]);
  });

  it('names the values, counts and prices in Bangla', () => {
    TestBed.inject(I18nStore).set('bn');
    const rose: FacetValue = { ...value('Rose', 12), label_bn: 'গোলাপি' };
    create({ ...FACETS, attributes: { color: [rose] } });
    expect(group('রং').textContent).toMatch(/গোলাপি\s*১২/);
    expect(group('ব্র্যান্ড').textContent).toMatch(/Lune\s*৪/);
    expect(group('দাম').textContent).toContain('৳২২০ থেকে ৳১,৭৯০');
  });

  it('offers to clear the filters only while there are some', () => {
    create(FACETS);
    expect(button('Clear filters')).toBeUndefined();
    create(FACETS, { ...EMPTY, color: ['Black'], price_min: 100 });
    button('Clear filters (2)').click();
    expect(cleared).toBe(1);
  });
});
