import { ChangeDetectionStrategy, Component, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { NumPipe, TakaPipe } from './format';
import { FIXED_LOCALE, I18nStore, LOCALE_KEY, messageOf, parseLocale, readCookie, translate } from './i18n.store';
import { BN } from './i18n/bn';
import { EN } from './i18n/en';
import { localDigits } from './i18n/message';
import { TPipe } from './t.pipe';

@Component({
  imports: [TPipe, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="lbl">{{ 'nav.home' | t }}</span><span class="amt">{{ 1250 | taka }}</span>`,
})
class BilingualHost {}

@Component({
  imports: [TPipe, NumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ text.saved | t: { count: 3 } }} / {{ 12 | num }}`,
})
class PageWithItsOwnText {
  protected readonly text = { saved: { en: 'Saved {count} items', bn: '{count}টি সেভ হয়েছে' } };
}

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

  it('hands out a text of the catalog in both languages', () => {
    expect(messageOf('nav.home')).toEqual({ en: 'Home', bn: 'হোম' });
  });

  it('takes a text that a page keeps beside itself', () => {
    const text = { en: 'Order {code}', bn: 'অর্ডার {code}' };
    expect(translate('en', text, { code: 'SC100123' })).toBe('Order SC100123');
    expect(translate('bn', text, { code: 'SC100123' })).toBe('অর্ডার SC100123');
  });

  it('writes numbers in Bangla digits, but not the digits of a code', () => {
    expect(translate('en', 'catalog.many', { count: 120 })).toBe('120 products');
    expect(translate('bn', 'catalog.many', { count: 120 })).toBe('১২০টি পণ্য');
    expect(translate('bn', 'cart.couponApplied', { code: 'EID25' })).toBe('EID25 কুপন যোগ হয়েছে');
  });

  it('writes the digits of any number in Bangla', () => {
    expect(localDigits('0123456789', 'bn')).toBe('০১২৩৪৫৬৭৮৯');
    expect(localDigits(4.5, 'bn')).toBe('৪.৫');
    expect(localDigits(4.5, 'en')).toBe('4.5');
  });
});

describe('I18nStore and t pipe', () => {
  beforeEach(() => {
    localStorage.clear();
    document.cookie = `${LOCALE_KEY}=; path=/; max-age=0`;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] });
  });

  it('keeps to one language in an app that has only one', () => {
    localStorage.setItem(LOCALE_KEY, 'bn');
    TestBed.configureTestingModule({ providers: [{ provide: FIXED_LOCALE, useValue: 'en' }] });
    expect(TestBed.inject(I18nStore).locale()).toBe('en');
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

  it('says a text that comes in both languages, and leaves the words of staff alone', () => {
    const store = TestBed.inject(I18nStore);
    store.set('bn');
    expect(store.say({ en: 'Link copied', bn: 'লিংক কপি হয়েছে' })).toBe('লিংক কপি হয়েছে');
    expect(store.say('Eid collection')).toBe('Eid collection');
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

  it('switches the texts and numbers of a page that brings its own', async () => {
    const fixture = TestBed.createComponent(PageWithItsOwnText);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toBe('Saved 3 items / 12');

    TestBed.inject(I18nStore).set('bn');
    await fixture.whenStable();
    expect(el.textContent).toBe('৩টি সেভ হয়েছে / ১২');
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
