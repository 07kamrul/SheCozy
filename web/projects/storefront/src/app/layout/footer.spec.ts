import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BrandStore } from '../core/brand';
import { I18nStore } from '../core/i18n.store';
import { wordsOf } from '../testing/words-of';
import { FooterComponent } from './footer';

describe('FooterComponent', () => {
  it('is all in Bangla, with the year too', () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(BrandStore).load({
      address: 'Dhaka, Bangladesh',
      address_bn: 'ঢাকা, বাংলাদেশ',
    });
    const i18n = TestBed.inject(I18nStore);
    i18n.set('bn');
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    const groups = [...page.querySelectorAll('nav')].map((nav) => nav.getAttribute('aria-label'));
    expect(groups).toEqual(['প্রয়োজনীয় লিংক', 'অ্যাকাউন্ট']);
    expect([...page.querySelectorAll('nav a')].map(wordsOf)).toContain('আমার অর্ডার');
    const year = i18n.num(new Date().getFullYear());
    expect(wordsOf(page.querySelector('footer p'))).toBe(`© ${year} শিকোজি। সর্বস্বত্ব সংরক্ষিত।`);
    expect(wordsOf(page)).toContain('ঢাকা, বাংলাদেশ');
    // The stores and the shop keep the names they have.
    const names = /Google Play|App Store|SheCozy|[\w.]+@[\w.]+/g;
    expect(wordsOf(page).replace(names, '')).not.toMatch(/[A-Za-z]{2,}/);
  });
});
