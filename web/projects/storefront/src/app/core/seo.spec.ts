import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { BrandStore, DEFAULT_BRAND } from './brand';
import { I18nStore } from './i18n.store';
import { Seo, canonicalPath, trimDescription } from './seo';

const meta = (selector: string) => document.head.querySelector(`meta[${selector}]`)?.getAttribute('content');

describe('canonicalPath', () => {
  it('drops the query string and fragment', () => {
    expect(canonicalPath('/shop?page=2#top')).toBe('/shop');
    expect(canonicalPath('?q=a')).toBe('/');
  });
});

describe('Seo', () => {
  beforeEach(() => {
    document.head.innerHTML = '<link rel="icon" type="image/svg+xml" href="/brand/icon.svg">';
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('titles a page with the shop name', () => {
    TestBed.inject(Seo).set('Contact us', 'Message the {store} team.');
    TestBed.tick();

    expect(document.title).toBe(`Contact us | ${DEFAULT_BRAND.name_en}`);
    expect(meta('name="description"')).toBe(`Message the ${DEFAULT_BRAND.name_en} team.`);
    expect(meta('property="og:site_name"')).toBe(DEFAULT_BRAND.name_en);
  });

  it('follows the language of the shopper', () => {
    TestBed.inject(Seo).set(
      { en: 'Contact us', bn: 'যোগাযোগ' },
      { en: 'Message the {store} team.', bn: '{store}-কে মেসেজ দিন।' },
    );
    TestBed.tick();
    expect(document.title).toBe(`Contact us | ${DEFAULT_BRAND.name_en}`);
    expect(meta('property="og:locale"')).toBe('en_BD');

    TestBed.inject(I18nStore).set('bn');
    TestBed.tick();
    expect(document.title).toBe(`যোগাযোগ | ${DEFAULT_BRAND.name_bn}`);
    expect(meta('name="description"')).toBe(`${DEFAULT_BRAND.name_bn}-কে মেসেজ দিন।`);
    expect(meta('property="og:site_name"')).toBe(DEFAULT_BRAND.name_bn);
    expect(meta('property="og:locale"')).toBe('bn_BD');
  });

  it('describes the home page in Bangla until an admin writes a text of their own', () => {
    TestBed.inject(I18nStore).set('bn');
    TestBed.inject(Seo).set(null);
    TestBed.tick();
    expect(document.title).toMatch(/^শিকোজি \| [\u0980-\u09ff]/);
    expect(meta('name="description"')).toContain('শিকোজি');

    TestBed.inject(BrandStore).load({ seo_title: 'Soft things', seo_description: 'By {store}' });
    TestBed.tick();
    expect(document.title).toBe('Soft things');
    expect(meta('name="description"')).toBe(`By ${DEFAULT_BRAND.name_bn}`);
  });

  it('describes the shop on a page that has no text of its own', () => {
    TestBed.inject(Seo).set('Lookbook', { en: '', bn: ' ' });
    TestBed.tick();
    expect(meta('name="description"')).toContain(DEFAULT_BRAND.name_en);

    TestBed.inject(I18nStore).set('bn');
    TestBed.tick();
    expect(meta('name="description"')).toContain(DEFAULT_BRAND.name_bn);
  });

  it('updates the page once the saved shop profile has loaded', () => {
    const seo = TestBed.inject(Seo);
    seo.set(null);
    TestBed.tick();

    TestBed.inject(BrandStore).load({
      name_en: 'Rosalie',
      seo_title: '{store}: soft things',
      seo_description: 'By {store}',
      share_image_url: '/media/brand/share.webp',
      favicon_url: '/media/brand/icon.webp',
    });
    TestBed.tick();

    expect(document.title).toBe('Rosalie: soft things');
    expect(meta('name="description"')).toBe('By Rosalie');
    expect(meta('property="og:image"')).toBe(`${location.origin}/media/brand/share.webp`);
    expect(document.head.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe('/media/brand/icon.webp');
  });

  it('does not repeat the shop name when the title already has it', () => {
    TestBed.inject(Seo).set(`Lace Bra | ${DEFAULT_BRAND.name_en}`);
    TestBed.tick();

    expect(document.title).toBe(`Lace Bra | ${DEFAULT_BRAND.name_en}`);
  });

  it('keeps an absolute image address as it is', () => {
    TestBed.inject(Seo).set('Post', null, 'https://cdn.example.com/a.webp');
    TestBed.tick();

    expect(meta('property="og:image"')).toBe('https://cdn.example.com/a.webp');
    expect(meta('name="twitter:card"')).toBe('summary_large_image');
    expect(meta('name="twitter:image"')).toBe('https://cdn.example.com/a.webp');
    expect(meta('property="og:type"')).toBe('website');
    expect(meta('name="robots"')).toContain('index, follow');
  });

  it('sets product OG tags and removes them on subsequent non-product pages', () => {
    const seo = TestBed.inject(Seo);
    seo.set('Lace Bra', 'Soft lace bra', '/media/bra.webp', {
      type: 'product',
      imageAlt: 'Lace Bra',
      productMeta: { price: '850.00', currency: 'BDT', availability: 'in stock' },
    });
    TestBed.tick();

    expect(meta('property="og:type"')).toBe('product');
    expect(meta('property="product:price:amount"')).toBe('850.00');
    expect(meta('property="product:price:currency"')).toBe('BDT');
    expect(meta('property="product:availability"')).toBe('in stock');

    seo.set('Page not found', null, null, { robots: 'noindex, nofollow' });
    TestBed.tick();

    expect(meta('name="robots"')).toBe('noindex, nofollow');
    expect(meta('property="product:price:amount"')).toBeUndefined();
  });

  it('trims long descriptions at a word boundary around 160 chars', () => {
    const long = 'Shop comfortable bras and nightwear online in Bangladesh '.repeat(4);
    const trimmed = trimDescription(long, 160);
    expect(trimmed.length).toBeLessThanOrEqual(160);
    expect(trimmed.endsWith('…')).toBe(true);
  });
});
