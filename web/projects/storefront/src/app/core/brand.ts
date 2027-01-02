import { Injectable, signal } from '@angular/core';

import { Message } from './i18n/message';

/** Six colours as #rrggbb. theme.ts works out all others from them. */
export interface BrandColors {
  color_page: string;
  /** Soft panels and strips. */
  color_soft: string;
  /** Icons, large headings and decoration. */
  color_accent: string;
  /** Buttons, and links in a slightly darker shade. */
  color_button: string;
  color_text: string;
  /** Headings, the announcement strip and the footer. */
  color_dark: string;
}

/** The shop's identity. An admin edits every field under Settings > Store profile (the "store" setting). */
export interface Brand extends BrandColors {
  name_en: string;
  name_bn: string;
  tagline_en: string;
  tagline_bn: string;
  /** Contacts are empty until an admin saves real ones; empty ones are not shown. */
  phone: string;
  email: string;
  address: string;
  /** Without one, Bangla pages show `address`. */
  address_bn: string;
  /** Uploaded images. Empty means the built-in ones in public/. */
  logo_url: string;
  favicon_url: string;
  share_image_url: string;
  /** `{store}` stands for the shop's name. */
  seo_title: string;
  seo_description: string;
}

/** What search results say about the home page until an admin writes a text, which is then in one language. */
export const DEFAULT_SEO = {
  title: {
    en: '{store} | Buy Bras, Lingerie, Nightwear & Shapewear Online in Bangladesh',
    bn: '{store} | অনলাইনে কিনুন ব্রা, অন্তর্বাস, নাইটওয়্যার ও শেপওয়্যার',
  },
  description: {
    en: 'Shop comfortable bras, panties, lingerie, nightwear & shapewear online in Bangladesh at {store}. Discreet plain-box delivery & Cash on Delivery nationwide.',
    bn: '{store}-এ অনলাইনে কিনুন আরামদায়ক ব্রা, প্যান্টি, নাইটওয়্যার ও শেপওয়্যার। গোপনীয় সাধারণ বাক্সে ডেলিভারি, সারা বাংলাদেশে ক্যাশ অন ডেলিভারি।',
  },
} as const satisfies Record<string, Message>;

/**
 * Used until the settings have loaded and for fields that are not filled in. The backend keeps the same name in
 * backend/app/core/brand.py; index.html and manifest.webmanifest repeat these texts (see brand-files.spec.ts).
 */
export const DEFAULT_BRAND: Brand = {
  name_en: 'SheCozy',
  name_bn: 'শিকোজি',
  tagline_en: 'Comfort that feels like you',
  tagline_bn: 'আরাম, ঠিক আপনার মতো',
  phone: '',
  email: '',
  address: '',
  address_bn: '',
  logo_url: '',
  favicon_url: '',
  share_image_url: '',
  color_page: '#fff8f7',
  color_soft: '#fff0f1',
  color_accent: '#8c3b4e',
  color_button: '#6f2437',
  color_text: '#221a1b',
  color_dark: '#2a161f',
  seo_title: DEFAULT_SEO.title.en,
  seo_description: DEFAULT_SEO.description.en,
};

/** Our own drawings in public/brand. Static files are cached for a year, so a changed one needs a new name. */
export const BUILT_IN_MARK = '/brand/mark.v2.svg';
export const BUILT_IN_LOGO = '/brand/icon-512.png';
export const BUILT_IN_SHARE_IMAGE = '/brand/share.png';
/** Folded cotton beside a plain box: the home page without banners, and the app page. */
export const BUILT_IN_HERO = '/brand/hero-comfort.v1.webp';
export const PLACEHOLDER_IMAGE = '/brand/no-photo.svg';

/** Number that older versions saved by default. Nobody answers it. */
const MADE_UP_PHONE = '1700000000';
export const BRAND_IMAGE_FIELDS = ['logo_url', 'favicon_url', 'share_image_url'] as const;
export const BRAND_COLOR_FIELDS = [
  'color_page',
  'color_soft',
  'color_accent',
  'color_button',
  'color_text',
  'color_dark',
] as const satisfies readonly (keyof BrandColors)[];
const IMAGE_URL = /^(?:\/(?!\/)|https:\/\/)\S+$/i;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export const isMadeUpPhone = (phone: string): boolean =>
  phone.replace(/\D/g, '').endsWith(MADE_UP_PHONE);

/** An uploaded file or an https:// link; never javascript: or another protocol. */
export const isBrandImage = (url: string): boolean => IMAGE_URL.test(url);

export const isHexColor = (color: string): boolean => HEX_COLOR.test(color);

const isOneOf = (fields: readonly string[], key: keyof Brand): boolean => fields.includes(key);

/** The saved profile (untrusted), with the default wherever a value is missing, blank or unusable. */
export function brandFromSettings(saved: unknown): Brand {
  const source =
    typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {};
  const text = (key: keyof Brand): string => {
    const value = source[key];
    if (typeof value !== 'string') return '';
    return isOneOf(BRAND_COLOR_FIELDS, key) ? value.trim().toLowerCase() : value.trim();
  };
  const isUsable = (key: keyof Brand): boolean => {
    const value = text(key);
    if (!value) return false;
    if (key === 'phone') return !isMadeUpPhone(value);
    if (isOneOf(BRAND_COLOR_FIELDS, key)) return isHexColor(value);
    return !isOneOf(BRAND_IMAGE_FIELDS, key) || isBrandImage(value);
  };
  const keys = Object.keys(DEFAULT_BRAND) as (keyof Brand)[];
  return Object.fromEntries(
    keys.map((k) => [k, isUsable(k) ? text(k) : DEFAULT_BRAND[k]]),
  ) as unknown as Brand;
}

export function telLink(phone: string): string {
  return `tel:${phone.replace(/[^+\d]/g, '')}`;
}

/** Puts the shop's name in place of every `{store}`. */
export function withStoreName(text: string, name: string): string {
  return text.replaceAll('{store}', () => name);
}

/** Holds the profile for the whole app. SettingsStore fills it once the public settings have loaded. */
@Injectable({ providedIn: 'root' })
export class BrandStore {
  private readonly _brand = signal<Brand>(DEFAULT_BRAND);
  readonly brand = this._brand.asReadonly();

  load(saved: unknown): void {
    this._brand.set(brandFromSettings(saved));
  }
}
