import { Setting } from '../../core/admin.types';

export interface AppLinks {
  android: string;
  ios: string;
}
export interface SocialLinks {
  facebook: string;
  instagram: string;
  youtube: string;
  tiktok: string;
}
export interface FeatureToggles {
  image_search: boolean;
  compare: boolean;
  messenger_chat: boolean;
}
export interface SocialLogin {
  google_client_id: string;
  facebook_app_id: string;
}

/** Public storefront settings edited through typed inputs (each top-level key is one setting). */
export interface IntegrationsForm {
  whatsapp_number: string;
  messenger_page_id: string;
  ga4_measurement_id: string;
  meta_pixel_id: string;
  app_links: AppLinks;
  social_links: SocialLinks;
  features: FeatureToggles;
  social_login: SocialLogin;
}

export const EMPTY_INTEGRATIONS: IntegrationsForm = {
  whatsapp_number: '',
  messenger_page_id: '',
  ga4_measurement_id: '',
  meta_pixel_id: '',
  app_links: { android: '', ios: '' },
  social_links: { facebook: '', instagram: '', youtube: '', tiktok: '' },
  features: { image_search: false, compare: false, messenger_chat: false },
  social_login: { google_client_id: '', facebook_app_id: '' },
};

export const INTEGRATION_KEYS = Object.keys(EMPTY_INTEGRATIONS) as (keyof IntegrationsForm)[];

type Group = 'app_links' | 'social_links' | 'features' | 'social_login';
type ScalarKey = 'whatsapp_number' | 'messenger_page_id' | 'ga4_measurement_id' | 'meta_pixel_id';
const SCALAR_KEYS: readonly ScalarKey[] = [
  'whatsapp_number',
  'messenger_page_id',
  'ga4_measurement_id',
  'meta_pixel_id',
];
const GROUP_KEYS: readonly Group[] = ['app_links', 'social_links', 'features', 'social_login'];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Merge a stored object onto defaults, keeping only fields of the default's type. */
function mergeGroup<T extends object>(defaults: T, stored: unknown): T {
  if (!isRecord(stored)) return { ...defaults };
  const entries = Object.entries(defaults).map(([k, d]) => {
    const v = stored[k];
    return [k, typeof v === typeof d ? v : d];
  });
  return Object.fromEntries(entries) as T;
}

export function integrationsFromSettings(settings: readonly Setting[]): IntegrationsForm {
  const stored = new Map(settings.map((s) => [s.key, s.value]));
  const scalars = Object.fromEntries(
    SCALAR_KEYS.map((k) => {
      const v = stored.get(k);
      return [k, typeof v === 'string' ? v : ''];
    }),
  ) as Pick<IntegrationsForm, ScalarKey>;
  const groups = Object.fromEntries(
    GROUP_KEYS.map((k) => [k, mergeGroup(EMPTY_INTEGRATIONS[k], stored.get(k))]),
  ) as Pick<IntegrationsForm, Group>;
  return { ...scalars, ...groups };
}

const HTTPS = /^https:\/\/\S+$/;
const RULES: Record<string, { pattern: RegExp; message: string }> = {
  whatsapp_number: { pattern: /^\+?\d{8,15}$/, message: 'Digits only, with country code, e.g. +8801711000000' },
  messenger_page_id: { pattern: /^\d{5,20}$/, message: 'Numeric Facebook page ID' },
  ga4_measurement_id: { pattern: /^G-[A-Z0-9]{4,20}$/, message: 'Looks like G-XXXXXXXXXX' },
  meta_pixel_id: { pattern: /^\d{6,20}$/, message: 'Numeric pixel ID' },
  'social_login.google_client_id': {
    pattern: /^[\w-]+\.apps\.googleusercontent\.com$/,
    message: 'Ends with .apps.googleusercontent.com',
  },
  'social_login.facebook_app_id': { pattern: /^\d{5,20}$/, message: 'Numeric Facebook app ID' },
};
const HTTPS_RULE = { pattern: HTTPS, message: 'Must be an https:// link' };

function flatStrings(f: IntegrationsForm): [string, string][] {
  const scalars = SCALAR_KEYS.map((k): [string, string] => [k, f[k]]);
  const nested = (['app_links', 'social_links', 'social_login'] as const).flatMap((g) =>
    Object.entries(f[g]).map(([k, v]): [string, string] => [`${g}.${k}`, v]),
  );
  return [...scalars, ...nested];
}

/** Errors keyed by field path ("app_links.android"); blank fields are always valid. */
export function validateIntegrations(f: IntegrationsForm): Record<string, string> {
  const failures = flatStrings(f)
    .filter(([, v]) => v.trim())
    .map(([path, v]): [string, string] | null => {
      const rule = RULES[path] ?? HTTPS_RULE;
      return rule.pattern.test(v.trim()) ? null : [path, rule.message];
    })
    .filter((e): e is [string, string] => e !== null);
  return Object.fromEntries(failures);
}

export interface SettingValue {
  key: keyof IntegrationsForm;
  value: unknown;
}

const blankToNull = (s: string): string | null => s.trim() || null;

function groupValue(group: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(group).map(([k, v]) => [k, typeof v === 'string' ? blankToNull(v) : v]),
  );
}

export function integrationsToSettings(f: IntegrationsForm): SettingValue[] {
  return INTEGRATION_KEYS.map((key) => {
    const v = f[key];
    return { key, value: typeof v === 'string' ? blankToNull(v) : groupValue(v) };
  });
}

/** Only the settings whose serialised value differs from what was loaded. */
export function changedIntegrationSettings(
  original: IntegrationsForm,
  next: IntegrationsForm,
): SettingValue[] {
  const before = new Map(integrationsToSettings(original).map((s) => [s.key, JSON.stringify(s.value)]));
  return integrationsToSettings(next).filter((s) => before.get(s.key) !== JSON.stringify(s.value));
}
