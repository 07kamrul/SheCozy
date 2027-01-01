import {
  DOCUMENT,
  EnvironmentProviders,
  effect,
  inject,
  provideAppInitializer,
} from '@angular/core';
import { Meta } from '@angular/platform-browser';

import { Brand, BrandColors, BrandStore, DEFAULT_BRAND } from './brand';
import { SettingsStore } from './settings.store';

const WHITE = '#ffffff';
const BLACK = '#000000';
/** WCAG AA: normal text, and large text or icons. */
const AA_TEXT = 4.5;
const AA_LARGE = 3;
const BUTTON_TOKENS = [
  'pink',
  'search',
  'util',
  'modal',
  'cta',
  'cta-end',
  'checkout',
  'confirm',
] as const;
const STYLE_ID = 'brand-theme';

type Rgb = readonly [number, number, number];

const channels = (hex: string): Rgb =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;

/** `from` with the given share (0 to 1) of `to` in it. */
export function mix(from: string, to: string, share: number): string {
  const target = channels(to);
  const mixed = channels(from).map((value, i) => Math.round(value + (target[i] - value) * share));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Every colour of the site, worked out from the six in the store profile. styles.css holds the defaults. */
export function themeTokens(brand: BrandColors): Readonly<Record<string, string>> {
  const {
    color_page: page,
    color_soft: soft,
    color_accent: accent,
    color_button: button,
    color_text: text,
    color_dark: dark,
  } = brand;
  return {
    '--color-cream': page,
    '--color-brand-50': mix(soft, WHITE, 0.6),
    '--color-brand-100': soft,
    '--color-brand-200': mix(soft, accent, 0.2),
    '--color-brand-300': mix(soft, accent, 0.5),
    '--color-brand-400': accent,
    '--color-brand-500': button,
    '--color-brand-600': mix(button, BLACK, 0.2),
    '--color-brand-700': mix(button, text, 0.35),
    '--color-brand-800': mix(button, text, 0.7),
    '--color-ink': text,
    '--color-plum': dark,
    '--color-muted': mix(text, WHITE, 0.22),
    '--color-line': mix(mix(soft, accent, 0.15), text, 0.12),
    '--color-field': mix(text, WHITE, 0.45),
    '--color-gray-50': mix(page, text, 0.03),
    '--color-gray-100': mix(page, text, 0.06),
    '--color-gray-200': mix(page, text, 0.12),
    '--color-gray-300': mix(page, text, 0.24),
    '--color-gray-400': mix(text, WHITE, 0.31),
    '--color-gray-500': mix(text, WHITE, 0.22),
    '--color-gray-600': mix(text, WHITE, 0.12),
    '--color-gray-700': mix(text, WHITE, 0.06),
    '--color-gray-800': mix(text, BLACK, 0.1),
    '--color-gray-900': mix(text, BLACK, 0.3),
  };
}

/** The fixed pinks of the shop design, in the colours of a store that changed its own. */
function designTokens(brand: BrandColors): Readonly<Record<string, string>> {
  const { color_button: button, color_dark: dark, color_soft: soft } = brand;
  return {
    ...(button !== DEFAULT_BRAND.color_button &&
      Object.fromEntries(BUTTON_TOKENS.map((name) => [`--color-bs-${name}`, button]))),
    ...(dark !== DEFAULT_BRAND.color_dark && { '--color-bs-hover': dark }),
    ...(soft !== DEFAULT_BRAND.color_soft && { '--color-bs-soft-pink': soft }),
  };
}

/** What would be hard to read with these colours, in words for the admin. */
export function contrastProblems(brand: BrandColors): string[] {
  const token = themeTokens(brand);
  const page = brand.color_page;
  const soft = brand.color_soft;
  const checks: readonly [string, string, string, number][] = [
    ['White text on buttons', WHITE, brand.color_button, AA_TEXT],
    ['White text on the footer', WHITE, brand.color_dark, AA_TEXT],
    ['Headings on the page', brand.color_dark, page, AA_TEXT],
    ['Headings on soft panels', brand.color_dark, soft, AA_TEXT],
    ['Text on the page', brand.color_text, page, AA_TEXT],
    ['Text on soft panels', brand.color_text, soft, AA_TEXT],
    ['Small grey text on the page', token['--color-muted'], page, AA_TEXT],
    ['Small grey text on soft panels', token['--color-muted'], soft, AA_TEXT],
    ['Links on the page', token['--color-brand-600'], page, AA_TEXT],
    ['Links on soft panels', token['--color-brand-600'], soft, AA_TEXT],
    ['Icons and large headings on the page', brand.color_accent, page, AA_LARGE],
  ];
  return checks
    .map(([what, a, b, needed]): [string, number, number] => [what, contrast(a, b), needed])
    .filter(([, ratio, needed]) => ratio < needed)
    .map(([what, ratio, needed]) => `${what}: contrast ${ratio.toFixed(1)}, needs ${needed}`);
}

function showColors(doc: Document, brand: Brand): void {
  const defaults = themeTokens(DEFAULT_BRAND);
  const changed = Object.entries({ ...themeTokens(brand), ...designTokens(brand) }).filter(
    ([name, value]) => defaults[name] !== value,
  );
  const existing = doc.getElementById(STYLE_ID);
  if (!changed.length) {
    existing?.remove();
    return;
  }
  const style =
    existing ?? doc.head.appendChild(Object.assign(doc.createElement('style'), { id: STYLE_ID }));
  // Safe to write out: brandFromSettings() lets only #rrggbb values through.
  style.textContent = `:root{${changed.map(([name, value]) => `${name}:${value}`).join(';')}}`;
}

/** Keeps the page's colours in step with the store profile. */
export function followBrandColors(): void {
  const doc = inject(DOCUMENT);
  const meta = inject(Meta);
  const brand = inject(BrandStore).brand;
  effect(() => {
    showColors(doc, brand());
    meta.updateTag({ name: 'theme-color', content: brand().color_soft });
  });
}

export const provideBrandColors = (): EnvironmentProviders =>
  provideAppInitializer(() => {
    // Load the settings first, so a page from the server never flashes back to the default colours.
    inject(SettingsStore);
    followBrandColors();
  });
