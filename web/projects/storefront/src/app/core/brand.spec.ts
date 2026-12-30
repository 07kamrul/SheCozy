import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { ProductDetail } from './api.types';
import { BrandStore, DEFAULT_BRAND, brandFromSettings, withStoreName } from './brand';
import { I18nStore } from './i18n.store';
import { BN } from './i18n/bn';
import { EN } from './i18n/en';
import { organizationJsonLd, productJsonLd, websiteJsonLd } from './structured-data';

describe('brandFromSettings', () => {
  it.each([undefined, null, 'SheCozy', 5, []])('uses the defaults for %s', (saved) => {
    expect(brandFromSettings(saved)).toEqual(DEFAULT_BRAND);
  });

  it('prefers saved values, trims them and falls back for blank ones', () => {
    const brand = brandFromSettings({ name_en: ' Rosalie ', name_bn: ' ', phone: '+8801811111111', extra: 'x' });

    expect(brand.name_en).toBe('Rosalie');
    expect(brand.name_bn).toBe(DEFAULT_BRAND.name_bn);
    expect(brand.phone).toBe('+8801811111111');
    expect(brand).not.toHaveProperty('extra');
  });

  it('has no contacts until an admin saves them', () => {
    expect([DEFAULT_BRAND.phone, DEFAULT_BRAND.email, DEFAULT_BRAND.address]).toEqual(['', '', '']);
  });

  it.each(['+8801700000000', '+880 1700-000000', '01700000000'])(
    'drops the made-up number %s that older versions saved',
    (phone) => {
      expect(brandFromSettings({ phone }).phone).toBe('');
    },
  );

  it('accepts only images from this site or over https', () => {
    const images = (logo_url: string) => brandFromSettings({ logo_url }).logo_url;

    expect(images('/media/brand/logo.webp')).toBe('/media/brand/logo.webp');
    expect(images('https://cdn.example.com/logo.svg')).toBe('https://cdn.example.com/logo.svg');
    expect(images('javascript:alert(1)')).toBe('');
    expect(images('//evil.example.com/logo.svg')).toBe('');
    expect(images('http://cdn.example.com/logo.svg')).toBe('');
  });
});

describe('withStoreName', () => {
  it('fills every {store}', () => {
    expect(withStoreName('{store} | About {store}', 'Rosalie')).toBe('Rosalie | About Rosalie');
  });

  it('inserts names with special replacement characters as they are', () => {
    expect(withStoreName('Hi {store}', 'A$&B')).toBe('Hi A$&B');
  });
});

describe('texts that carry the shop name', () => {
  beforeEach(() => {
    localStorage.clear();
    document.cookie = 'sc_lang=; path=/; max-age=0';
    TestBed.resetTestingModule();
  });

  it('are translated with the saved name in either language', () => {
    TestBed.inject(BrandStore).load({ name_en: 'Rosalie', name_bn: 'রোজালি' });
    const i18n = TestBed.inject(I18nStore);

    expect(i18n.t('pwa.installTitle')).toContain('Rosalie');
    i18n.set('bn');
    expect(i18n.t('pwa.installTitle')).toContain('রোজালি');
  });

  it('never have the default name typed in', () => {
    const typedIn = [...Object.values(EN), ...Object.values(BN)].filter((text) => text.includes(DEFAULT_BRAND.name_en));

    expect(typedIn).toEqual([]);
  });

  it('appear in the structured data together with saved contacts', () => {
    const brand = brandFromSettings({ name_en: 'Rosalie', phone: '+8801811111111', logo_url: '/media/brand/l.webp' });
    const organization = organizationJsonLd('https://shop.test', [], brand) as Record<string, any>;

    expect(organization['name']).toBe('Rosalie');
    expect(organization['logo']).toBe('https://shop.test/media/brand/l.webp');
    expect(organization['contactPoint']).toMatchObject({ '@type': 'ContactPoint', telephone: '+8801811111111' });
    expect(websiteJsonLd('https://shop.test', brand)['name']).toBe('Rosalie');
  });

  it('point at product photos by their full address', () => {
    const product = {
      slug: 'a', name_en: 'A', images: [{ url: '/media/products/a.webp' }], variants: [], categories: [],
      price_min: '1', price_max: '1', review_count: 0,
    } as unknown as ProductDetail;

    expect(productJsonLd('https://shop.test', product)['image']).toEqual(['https://shop.test/media/products/a.webp']);
  });

  it('leave contacts out of the structured data until they are saved', () => {
    expect(organizationJsonLd('https://shop.test', [])).not.toHaveProperty('contactPoint');
  });
});
