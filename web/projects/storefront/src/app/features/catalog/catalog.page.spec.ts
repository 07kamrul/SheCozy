import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';

import { Api, ApiFailure } from '../../core/api';
import { CategoryDetail, CategoryNode, Facets, Paged, ProductCard } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService, ProductQuery } from '../../core/services';
import { CatalogPage } from './catalog.page';

const category = (slug: string, name_en: string, name_bn: string, children: unknown[] = []) =>
  ({ id: slug.length, slug, name_en, name_bn, children }) as unknown as CategoryNode;
const LACE = category('lace-bra', 'Lace Bra', 'লেস ব্রা');
const TREE = [category('bras', 'Bras', 'ব্রা', [LACE, category('sports-bra', 'Sports Bra', '')])];
const FACETS: Facets = {
  attributes: { size: [{ value: '34B', label: '34B', color_hex: null, count: 2 }] },
};
const PRODUCT = { id: 1, slug: 'a', name_en: 'Lace Bra One', price: '650.00', tags: [] };

const answer = (count: number, facets: Facets = FACETS): Paged<ProductCard[]> => ({
  items: Array.from({ length: count }, (_, i) => ({ ...PRODUCT, id: i + 1 }) as never),
  meta: { page: 1, limit: 24, total: count, facets },
});

describe('CatalogPage', () => {
  let answers: Observable<Paged<ProductCard[]>>;
  let detail: Observable<CategoryDetail>;
  let asked: ProductQuery[];

  beforeEach(() => {
    asked = [];
    answers = of(answer(2));
    detail = of({ category: LACE, breadcrumb: [TREE[0]], children: [], size_chart: null });
    const catalog = {
      categoryTree: () => of(TREE),
      category: () => detail,
      products: (query: ProductQuery) => {
        asked.push(query);
        return answers;
      },
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogService, useValue: catalog },
        { provide: Api, useValue: { get: () => of({}) } },
      ],
    });
  });

  async function open(inputs: Record<string, unknown>): Promise<ComponentFixture<CatalogPage>> {
    const fixture = TestBed.createComponent(CatalogPage);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    return fixture;
  }
  const host = (fixture: ComponentFixture<CatalogPage>): HTMLElement => fixture.nativeElement;
  const texts = (fixture: ComponentFixture<CatalogPage>, selector: string): string[] =>
    [...host(fixture).querySelectorAll(selector)].map((el) => el.textContent?.trim() ?? '');

  it('offers each chosen filter as a chip that takes only that one off', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const page = await open({ mode: 'all', size: '34B,36B' });

    const chip = [...host(page).querySelectorAll<HTMLButtonElement>('button.chip')].find(
      (button) => button.textContent!.replace(/\s+/g, ' ').trim() === 'Remove filter: 34B',
    )!;
    chip.click();

    expect(navigate.mock.lastCall![1]?.queryParams).toMatchObject({ size: '36B', page: null });
  });

  it('goes on to the next chip once one is taken off', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const page = await open({ mode: 'all', size: '34B,36B' });
    // Focus only works on a page that is in the document.
    document.body.append(host(page));
    const first = host(page).querySelector<HTMLButtonElement>('button.chip')!;
    first.focus();
    first.click();
    await page.whenStable();

    page.componentRef.setInput('size', '36B'); // what the router does with the new address
    await page.whenStable();

    expect(document.activeElement).toBe(host(page).querySelector('button.chip'));
    expect(document.activeElement?.textContent).toContain('36B');
    host(page).remove();
  });

  it('names the price chip with the range that it takes off', async () => {
    const page = await open({ mode: 'all', price_min: '500', price_max: '900' });

    const [name] = texts(page, 'button.chip').map((text) => text.replace(/\s+/g, ' '));

    expect(name).toMatch(/^Remove filter: .*500.*900/);
  });

  it('shows where the category is and the types next to it, in the chosen language', async () => {
    TestBed.inject(I18nStore).set('bn');
    const page = await open({ mode: 'category', slug: 'lace-bra' });
    expect(texts(page, 'h1')).toEqual(['লেস ব্রা']);
    expect(texts(page, 'sc-breadcrumb li')).toEqual(['হোম', 'ব্রা', 'লেস ব্রা']);
    expect(texts(page, '.chip')).toEqual(['লেস ব্রা', 'Sports Bra']);
    expect(host(page).querySelector('.chip[aria-current="page"]')?.textContent).toContain('লেস');
    expect(texts(page, 'sc-page-head p')).toEqual(['২টি পণ্য']);
    expect(document.title).toBe('লেস ব্রা | শিকোজি');
  });

  it('says in Bangla what was searched for and which filters are on', async () => {
    TestBed.inject(I18nStore).set('bn');
    const black = { value: 'Black', label: 'Black', label_bn: 'কালো', color_hex: null, count: 2 };
    answers = of(answer(2, { attributes: { color: [black] }, brands: [] }));
    const page = await open({ mode: 'search', q: 'padded bra', color: 'Black' });
    expect(texts(page, 'h1')).toEqual(['খোঁজার ফলাফল: “প্যাডেড ব্রা”']);
    expect(asked[0].q).toBe('padded bra');
    expect(texts(page, 'button.chip')[0].replace(/\s+/g, ' ')).toBe('ফিল্টার সরান: কালো');
    expect(
      [...host(page).querySelectorAll('#sort option')].map((o) => o.textContent?.trim()),
    ).toEqual([
      'নতুন আগে',
      'পুরোনো আগে',
      'দাম: কম থেকে বেশি',
      'দাম: বেশি থেকে কম',
      'বেশি বিক্রি হয়েছে',
      'সেরা রেটিং',
    ]);
  });

  it('keeps the filters and the count in place while the next answer is on its way', async () => {
    const page = await open({ mode: 'all' });
    answers = NEVER;
    page.componentRef.setInput('size', '34B');
    page.detectChanges();
    expect(host(page).querySelector('sc-product-skeleton')).not.toBeNull();
    expect(texts(page, 'aside legend')).toContain('Size');
    expect(texts(page, 'sc-page-head p')).toEqual(['2 products']);
    expect(asked.at(-1)?.size).toEqual(['34B']);
  });

  it('drops the filters and the count of the category that was open before', async () => {
    const page = await open({ mode: 'category', slug: 'lace-bra' });
    answers = NEVER;
    page.componentRef.setInput('slug', 'sports-bra');
    page.detectChanges();
    expect(texts(page, 'sc-page-head p')).toEqual([]);
    expect(texts(page, 'aside legend')).not.toContain('Size');
  });

  it('shows no count beside an error, but keeps the filters', async () => {
    const page = await open({ mode: 'all' });
    answers = throwError(() => new ApiFailure('NETWORK', 'Network error.', 0));
    page.componentRef.setInput('size', '34B');
    await page.whenStable();
    expect(host(page).querySelector('sc-error')).not.toBeNull();
    expect(texts(page, 'sc-page-head p')).toEqual([]);
    expect(texts(page, 'aside legend')).toContain('Size');
  });

  it('shows how the list is sorted', async () => {
    const page = await open({ mode: 'all', sort: 'price_desc' });
    const select = host(page).querySelector<HTMLSelectElement>('#sort')!;
    expect(select.value).toBe('price_desc');
    expect(asked[0].sort).toBe('price_desc');
  });

  it('offers to clear the filters when nothing matches them', async () => {
    answers = of(answer(0));
    const page = await open({ mode: 'all', color: 'Rose', in_stock: 'true' });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(texts(page, 'sc-empty p')).toEqual(['No products found', 'Try removing some filters.']);
    host(page).querySelector<HTMLButtonElement>('sc-empty button')!.click();
    expect(navigate.mock.calls[0][1]?.queryParams).toMatchObject({ color: null, in_stock: null });
  });

  it('says that new pieces are coming when a category is still empty', async () => {
    answers = of(answer(0));
    const page = await open({ mode: 'category', slug: 'lace-bra' });
    expect(texts(page, 'sc-empty p')[0]).toBe('Nothing here yet');
  });

  it('has a proper "not found" page for a category that does not exist', async () => {
    const missing = throwError(() => new ApiFailure('NOT_FOUND', 'Category not found', 404));
    detail = missing;
    answers = missing;
    const page = await open({ mode: 'category', slug: 'nope' });
    expect(texts(page, 'h1')).toEqual(["We couldn't find that page"]);
    expect(host(page).querySelector('sc-page-head')).toBeNull();
  });
});
