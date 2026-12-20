import { Setting } from '../../core/admin.types';

export interface StoreSetupForm {
  store: {
    name_en: string;
    name_bn: string;
    phone: string;
    email: string;
    address: string;
  };
  shipping: {
    free_threshold: number;
    cod_otp_threshold: number;
  };
  policies: {
    return_days: number;
    panties_non_returnable: boolean;
    discreet_packaging: boolean;
  };
  announcement: {
    enabled: boolean;
    text_en: string;
    text_bn: string;
    link_url: string;
  };
}

export interface SettingChange {
  key: 'store' | 'shipping' | 'policies' | 'announcement';
  value: unknown;
  isPublic: boolean;
}

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

export function storeSetupFromSettings(settings: readonly Setting[]): StoreSetupForm {
  const byKey = new Map(settings.map((s) => [s.key, s.value]));
  const st = rec(byKey.get('store'));
  const sh = rec(byKey.get('shipping'));
  const po = rec(byKey.get('policies'));
  const an = rec(byKey.get('announcement'));

  return {
    store: {
      name_en: str(st['name_en'], 'SheCozy'),
      name_bn: str(st['name_bn'], 'শিকোজি'),
      phone: str(st['phone'], '+8801700000000'),
      email: str(st['email'], 'care@shecozy.com.bd'),
      address: str(st['address'], ''),
    },
    shipping: {
      free_threshold: num(sh['free_threshold'], 3000),
      cod_otp_threshold: num(sh['cod_otp_threshold'], 3000),
    },
    policies: {
      return_days: num(po['return_days'], 3),
      panties_non_returnable: bool(po['panties_non_returnable'], true),
      discreet_packaging: bool(po['discreet_packaging'], true),
    },
    announcement: {
      enabled: bool(an['enabled'], true),
      text_en: str(an['text_en'], 'Cash on Delivery | 100% Discreet Packaging | Download App'),
      text_bn: str(an['text_bn'], 'ক্যাশ অন ডেলিভারি | ১০০% গোপনীয় প্যাকেজিং | অ্যাপ ডাউনলোড করুন'),
      link_url: str(an['link_url'], '/app'),
    },
  };
}

export function changedStoreSetupSettings(
  original: StoreSetupForm,
  current: StoreSetupForm,
): SettingChange[] {
  const out: SettingChange[] = [];
  const check = (key: SettingChange['key'], isPublic: boolean): void => {
    if (JSON.stringify(original[key]) !== JSON.stringify(current[key])) {
      out.push({ key, value: current[key], isPublic });
    }
  };
  check('store', true);
  check('shipping', false);
  check('policies', true);
  check('announcement', true);
  return out;
}
