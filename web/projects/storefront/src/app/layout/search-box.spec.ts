import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { I18nStore, Locale } from '../core/i18n.store';
import { CatalogService } from '../core/services';
import { wordsOf } from '../testing/words-of';
import { SearchBoxComponent } from './search-box';

const FOUND = {
  products: [
    {
      slug: 'lace',
      name: 'Padded Lace Bra',
      name_bn: 'প্যাডেড লেইস ব্রা',
      image_url: null,
      price: '650.00',
    },
    { slug: 'plain', name: 'Padded Plain Bra', name_bn: null, image_url: null, price: null },
  ],
  categories: [{ slug: 'padded', name: 'Padded Bra', name_bn: 'প্যাডেড ব্রা' }],
};

describe('SearchBoxComponent', () => {
  const suggest = vi.fn(() => of(FOUND));
  beforeEach(() => {
    suggest.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  async function type(
    words: string,
    locale: Locale,
  ): Promise<ComponentFixture<SearchBoxComponent>> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CatalogService, useValue: { suggest } },
      ],
    });
    TestBed.inject(I18nStore).set(locale);
    const fixture = TestBed.createComponent(SearchBoxComponent);
    fixture.detectChanges();
    const field = page(fixture).querySelector<HTMLInputElement>('input[type=search]')!;
    field.value = words;
    field.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    return fixture;
  }
  const page = (fixture: ComponentFixture<SearchBoxComponent>): HTMLElement =>
    fixture.nativeElement as HTMLElement;
  const links = (fixture: ComponentFixture<SearchBoxComponent>): [string, string | null][] =>
    [...page(fixture).querySelectorAll('a')].map((a) => [wordsOf(a), a.getAttribute('href')]);

  it('suggests searches, categories and products in Bangla', async () => {
    const box = await type('প্যাডেড', 'bn');

    expect(suggest).toHaveBeenCalledWith('প্যাডেড');
    expect(links(box)).toEqual([
      ['প্যাডেড ব্রা', '/search?q=padded%20bra'],
      ['প্যাডেড ব্রা', '/category/padded'],
      ['প্যাডেড লেইস ব্রা ৳৬৫০', '/product/lace'],
      ['Padded Plain Bra', '/product/plain'],
    ]);
  });

  it('suggests them in English', async () => {
    const box = await type('padded', 'en');

    expect(links(box).map(([words]) => words)).toEqual([
      'padded bra',
      'Padded Bra',
      'Padded Lace Bra ৳650',
      'Padded Plain Bra',
    ]);
  });

  it('searches for the words as they were typed', async () => {
    const box = await type('প্যাডেড ব্রা', 'bn');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    page(box)
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));

    expect(navigate).toHaveBeenCalledWith(['/search'], { queryParams: { q: 'প্যাডেড ব্রা' } });
  });
});
