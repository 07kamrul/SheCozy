import { Setting } from '../../core/admin.types';

/**
 * Editable store-level settings. Only keys stored in the `settings` table belong here:
 * free-delivery thresholds live on shipping zones, the COD OTP threshold is server config,
 * and the storefront banner text is i18n — editing them here would have no effect.
 */
export interface StoreSetupForm {
  store: {
    name_en: string;
    name_bn: string;
    phone: string;
    email: string;
    address: string;
  };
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

export function storeSetupFromSettings(settings: readonly Setting[]): StoreSetupForm {
  const { store: st, policies: po } = rawStoreSetup(settings);
  return {
    store: {
      name_en: str(st['name_en'], 'SheCozy'),
      name_bn: str(st['name_bn'], 'শিকোজি'),
      phone: str(st['phone'], '+8801700000000'),
      email: str(st['email'], 'care@shecozy.com.bd'),
      address: str(st['address'], ''),
    },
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
