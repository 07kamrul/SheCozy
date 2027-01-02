import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { CategoryNode } from '../core/api.types';
import { I18nStore, Locale } from '../core/i18n.store';
import { CatalogService } from '../core/services';
import { wordsOf } from '../testing/words-of';
import { HeaderComponent } from './header';

const TREE = [
  { id: 1, slug: 'bra', name_en: 'Bras', name_bn: 'ব্রা', children: [] },
] as unknown as CategoryNode[];

describe('HeaderComponent', () => {
  function show(locale: Locale): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CatalogService, useValue: { categoryTree: () => of(TREE) } },
      ],
    });
    TestBed.inject(I18nStore).set(locale);
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  // A row that hides itself inside a sticky bar moves the page, which scrolls it back: it flickers for ever.
  it('keeps the categories of phones outside the sticky bar, so that they just scroll away', () => {
    const row = show('en').querySelector('[data-testid=phone-categories]')!;

    expect(row.querySelector('a[href="/category/bra"]')).not.toBeNull();
    expect(row.closest('header')).toBeNull();
    // The language is one tap away on a phone, not only inside the menu.
    expect(row.querySelector('button[lang="bn"]')).not.toBeNull();
  });

  it('offers the quick order by its name', () => {
    const name = (page: HTMLElement): string =>
      wordsOf(page.querySelector('header a[href="/one-click-order"]'));
    expect(name(show('en'))).toBe('1 -Click Order');
    TestBed.resetTestingModule();
    expect(name(show('bn'))).toBe('১ ক্লিকেই অর্ডার');
  });

  it('is all in Bangla, with the counts too', () => {
    const page = show('bn');
    expect(wordsOf(page.querySelector('a[href="/cart"]'))).toBe('ব্যাগ ০');
    expect(wordsOf(page.querySelector('a[href="/account/wishlist"]'))).toBe('উইশলিস্ট ০');
    expect(wordsOf(page).replace(/English|SheCozy/g, '')).not.toMatch(/[A-Za-z0-9]/);
  });
});
