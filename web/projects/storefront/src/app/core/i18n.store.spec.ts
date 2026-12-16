import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { I18nStore, LOCALE_KEY, parseLocale, readCookie, translate } from './i18n.store';
import { BN } from './i18n/bn';
import { EN } from './i18n/en';
import { TPipe } from './t.pipe';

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
    expect(store.t('nav.cart')).toBe('কার্ট');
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
  });
});

describe('readCookie robustness', () => {
  it('returns null for malformed percent-encoding instead of throwing', () => {
    expect(readCookie('sc_lang=%E0%A4%A', 'sc_lang')).toBeNull();
  });

  it('builds a cookie with Secure only on https', async () => {
    const { localeCookie } = await import('./i18n.store');
    expect(localeCookie('bn', true)).toBe('sc_lang=bn; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
    expect(localeCookie('en', false)).not.toContain('Secure');
  });
});
