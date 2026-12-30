import { Injectable, signal } from '@angular/core';

/** The shop's identity. An admin edits every field under Settings > Store profile (the "store" setting). */
export interface Brand {
  name_en: string;
  name_bn: string;
  tagline_en: string;
  tagline_bn: string;
  /** Contacts are empty until an admin saves real ones; empty ones are not shown. */
  phone: string;
  email: string;
  address: string;
  /** Uploaded images. Empty means the built-in ones in public/. */
  logo_url: string;
  favicon_url: string;
  share_image_url: string;
  /** `{store}` stands for the shop's name. */
  seo_title: string;
  seo_description: string;
}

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
  logo_url: '',
  favicon_url: '',
  share_image_url: '',
  seo_title: '{store} | Bras, nightwear & loungewear in Bangladesh',
  seo_description:
    'Soft bras, panties, nightwear and shapewear from {store}, sent in a plain box anywhere in Bangladesh. Pay when it arrives.',
};

/** Our own drawings in public/brand. Static files are cached for a year, so a changed one needs a new name. */
export const BUILT_IN_MARK = '/brand/mark.svg';
export const BUILT_IN_LOGO = '/brand/icon-512.png';
export const BUILT_IN_SHARE_IMAGE = '/brand/share.png';
export const PLACEHOLDER_IMAGE = '/brand/no-photo.svg';

/** Number that older versions saved by default. Nobody answers it. */
const MADE_UP_PHONE = '1700000000';
export const BRAND_IMAGE_FIELDS = ['logo_url', 'favicon_url', 'share_image_url'] as const;
const IMAGE_URL = /^(?:\/(?!\/)|https:\/\/)\S+$/i;

export const isMadeUpPhone = (phone: string): boolean => phone.replace(/\D/g, '').endsWith(MADE_UP_PHONE);

/** An uploaded file or an https:// link; never javascript: or another protocol. */
export const isBrandImage = (url: string): boolean => IMAGE_URL.test(url);

/** The saved profile (untrusted), with the default wherever a value is missing, blank or unusable. */
export function brandFromSettings(saved: unknown): Brand {
  const source = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {};
  const text = (key: keyof Brand): string => {
    const value = source[key];
    return typeof value === 'string' ? value.trim() : '';
  };
  const isUsable = (key: keyof Brand): boolean => {
    const value = text(key);
    if (!value) return false;
    if (key === 'phone') return !isMadeUpPhone(value);
    return !(BRAND_IMAGE_FIELDS as readonly string[]).includes(key) || isBrandImage(value);
  };
  const keys = Object.keys(DEFAULT_BRAND) as (keyof Brand)[];
  return Object.fromEntries(keys.map((k) => [k, isUsable(k) ? text(k) : DEFAULT_BRAND[k]])) as unknown as Brand;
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
