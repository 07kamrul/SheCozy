import {
  BRAND_COLOR_FIELDS,
  BRAND_IMAGE_FIELDS,
  Brand,
  DEFAULT_BRAND,
  isBrandImage,
  isHexColor,
  isMadeUpPhone,
} from '@shecozy/core/brand';
import { Setting } from '../../core/admin.types';

/**
 * Editable store-level settings. Only keys stored in the `settings` table belong here:
 * free-delivery thresholds live on shipping zones, the COD OTP threshold is server config,
 * and the storefront banner text is i18n — editing them here would have no effect.
 */
export interface StoreSetupForm {
  /** Blank fields use the website's defaults (DEFAULT_BRAND). */
  store: Brand;
  policies: {
    return_days: number;
    panties_non_returnable: boolean;
    discreet_packaging: boolean;
  };
}

export type StoreSetupKey = keyof StoreSetupForm;
export type RawStoreSetup = Record<StoreSetupKey, Record<string, unknown>>;

export interface SettingChange {
  key: StoreSetupKey;
  value: Record<string, unknown>;
  isPublic: boolean;
}

const VISIBILITY: Readonly<Record<StoreSetupKey, boolean>> = { store: true, policies: true };
const KEYS: readonly StoreSetupKey[] = ['store', 'policies'];

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number): number => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) ? n : fallback;
};
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/** Raw stored value per key, so a save can preserve keys this form does not edit. */
export function rawStoreSetup(settings: readonly Setting[]): RawStoreSetup {
  const byKey = new Map(settings.map((s) => [s.key, s.value]));
  return { store: rec(byKey.get('store')), policies: rec(byKey.get('policies')) };
}

function savedBrand(saved: Record<string, unknown>): Brand {
  const keys = Object.keys(DEFAULT_BRAND) as (keyof Brand)[];
  const brand = Object.fromEntries(keys.map((key) => [key, str(saved[key])])) as unknown as Brand;
  return {
    ...brand,
    name_en: brand.name_en || DEFAULT_BRAND.name_en,
    name_bn: brand.name_bn || DEFAULT_BRAND.name_bn,
    phone: isMadeUpPhone(brand.phone) ? '' : brand.phone,
  };
}

export function storeSetupFromSettings(settings: readonly Setting[]): StoreSetupForm {
  const { store: st, policies: po } = rawStoreSetup(settings);
  return {
    store: savedBrand(st),
    policies: {
      return_days: num(po['return_days'], 3),
      panties_non_returnable: bool(po['panties_non_returnable'], true),
      discreet_packaging: bool(po['discreet_packaging'], true),
    },
  };
}

/**
 * Changed groups only. Each value is the stored object merged with the edited fields,
 * so unknown keys (e.g. a logo URL added later) survive the save.
 */
export function changedStoreSetupSettings(
  original: StoreSetupForm,
  current: StoreSetupForm,
  raw: Partial<RawStoreSetup> = {},
): SettingChange[] {
  return KEYS.filter((key) => JSON.stringify(original[key]) !== JSON.stringify(current[key])).map(
    (key) => ({ key, value: { ...(raw[key] ?? {}), ...current[key] }, isPublic: VISIBILITY[key] }),
  );
}

const PHONE = /^\+?[\d\s-]{5,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Errors by field; every field except the English name may stay blank. */
export function validateStore(store: Brand): Record<string, string> {
  const checks: readonly [keyof Brand, boolean, string][] = [
    ['name_en', store.name_en.trim() !== '', 'The shop needs a name'],
    ['phone', !store.phone.trim() || PHONE.test(store.phone.trim()), 'Digits only, e.g. +8801711000000'],
    ['email', !store.email.trim() || EMAIL.test(store.email.trim()), 'Looks like name@example.com'],
    ...BRAND_IMAGE_FIELDS.map((key): [keyof Brand, boolean, string] => [
      key,
      !store[key] || isBrandImage(store[key]),
      'Upload an image or use an https:// link',
    ]),
    ...BRAND_COLOR_FIELDS.map((key): [keyof Brand, boolean, string] => [
      key,
      !store[key].trim() || isHexColor(store[key].trim()),
      `Six digits after a #, e.g. ${DEFAULT_BRAND[key]}`,
    ]),
  ];
  return Object.fromEntries(checks.filter(([, isValid]) => !isValid).map(([key, , message]) => [key, message]));
}
