/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { DEFAULT_BRAND, withStoreName } from './brand';

/** index.html and the app manifest are static files, so they carry a copy of the defaults in brand.ts. */
const read = (path: string): string => readFileSync(`${process.cwd()}/projects/storefront/${path}`, 'utf8');
const escapeHtml = (text: string): string => text.replaceAll('&', '&amp;');

describe('static files', () => {
  const html = read('src/index.html');
  const manifest = JSON.parse(read('public/manifest.webmanifest')) as Record<string, unknown>;
  const { name_en: name, seo_title: title, seo_description: description } = DEFAULT_BRAND;

  it('index.html repeats the default title, description and app name', () => {
    expect(html).toContain(`<title>${escapeHtml(withStoreName(title, name))}</title>`);
    expect(html).toContain(`<meta name="description" content="${escapeHtml(withStoreName(description, name))}">`);
    expect(html).toContain(`<meta name="apple-mobile-web-app-title" content="${name}">`);
  });

  it('the app manifest repeats the default name and description', () => {
    expect(manifest['name']).toBe(name);
    expect(manifest['short_name']).toBe(name);
    expect(manifest['description']).toBe(withStoreName(description, name));
  });

  it('both repeat the default colours', () => {
    expect(html).toContain(`<meta name="theme-color" content="${DEFAULT_BRAND.color_soft}">`);
    expect(manifest['theme_color']).toBe(DEFAULT_BRAND.color_soft);
    expect(manifest['background_color']).toBe(DEFAULT_BRAND.color_page);
  });
});
