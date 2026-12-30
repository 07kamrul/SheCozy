import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { BrandStore, DEFAULT_BRAND } from './brand';
import { Seo, canonicalPath } from './seo';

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
  });
});
