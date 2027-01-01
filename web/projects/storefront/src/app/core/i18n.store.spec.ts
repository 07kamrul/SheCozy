import { ChangeDetectionStrategy, Component, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { TakaPipe } from './format';
import { I18nStore, LOCALE_KEY, parseLocale, readCookie, translate } from './i18n.store';
import { BN } from './i18n/bn';
import { EN } from './i18n/en';
import { TPipe } from './t.pipe';

@Component({
  imports: [TPipe, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="lbl">{{ 'nav.home' | t }}</span><span class="amt">{{ 1250 | taka }}</span>`,
})
class BilingualHost {}

describe('i18n helpers', () => {
  it('falls back to English for unknown locale values', () => {
    expect(parseLocale('fr')).toBe('en');
    expect(parseLocale('bn')).toBe('bn');
    expect(parseLocale(null)).toBe('en');
  });

  it('reads a named cookie from a header', () => {
    expect(readCookie('a=1; sc_lang=bn; b=2', 'sc_lang')).toBe('bn');
    expect(readCookie(undefined, 'sc_lang')).toBeNull();
  });

  it('keeps the Bangla catalog complete', () => {
    expect(Object.keys(BN).sort()).toEqual(Object.keys(EN).sort());
  });

  it('fills placeholders', () => {
    expect(translate('en', 'nav.home')).toBe('Home');
    expect(translate('bn', 'nav.home')).toBe('হোম');
  });
});

describe('I18nStore and t pipe', () => {
  beforeEach(() => {
    localStorage.clear();
    document.cookie = `${LOCALE_KEY}=; path=/; max-age=0`;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] });
  });

  it('defaults to English', () => {
    expect(TestBed.inject(I18nStore).locale()).toBe('en');
  });

  it('switches language, persists it and sets the html lang attribute', () => {
    const store = TestBed.inject(I18nStore);
    store.set('bn');
    TestBed.tick();
    expect(store.t('nav.cart')).toBe('ব্যাগ');
    expect(localStorage.getItem(LOCALE_KEY)).toBe('bn');
    expect(document.cookie).toContain('sc_lang=bn');
    expect(document.documentElement.lang).toBe('bn');
  });

  it('uses the Bangla field only when the locale is Bangla and the field exists', () => {
    const store = TestBed.inject(I18nStore);
    expect(store.pick('Bra', 'ব্রা')).toBe('Bra');
    store.set('bn');
    expect(store.pick('Bra', 'ব্রা')).toBe('ব্রা');
    expect(store.pick('Bra', null)).toBe('Bra');
  });

  it('translates through the pipe and follows locale changes', () => {
    const store = TestBed.inject(I18nStore);
    const pipe = TestBed.runInInjectionContext(() => new TPipe());
    expect(pipe.transform('product.buyNow')).toBe('Buy now');
    store.set('bn');
    expect(pipe.transform('product.buyNow')).toBe('এখনই কিনুন');
    store.set('en');
    expect(pipe.transform('product.buyNow')).toBe('Buy now');
  });

  it('switches English <-> Bangla live inside OnPush components including Taka numerals', async () => {
    const store = TestBed.inject(I18nStore);
    const fixture = TestBed.createComponent(BilingualHost);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.lbl')?.textContent).toBe('Home');
    expect(el.querySelector('.amt')?.textContent).toBe('৳1,250');

    store.set('bn');
    await fixture.whenStable();
    expect(el.querySelector('.lbl')?.textContent).toBe('হোম');
    expect(el.querySelector('.amt')?.textContent).toBe('৳১,২৫০');

    store.set('en');
    await fixture.whenStable();
    expect(el.querySelector('.lbl')?.textContent).toBe('Home');
    expect(el.querySelector('.amt')?.textContent).toBe('৳1,250');
  });
});
