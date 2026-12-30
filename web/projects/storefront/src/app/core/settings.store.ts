import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, shareReplay, tap } from 'rxjs';

import { Api } from './api';
import { BrandStore } from './brand';
import { PageData } from './page-data';

export interface FeatureFlags {
  image_search: boolean;
  compare: boolean;
  messenger_chat: boolean;
}

/** Public storefront settings (`GET /settings/public`). Every key is optional server-side. */
export interface PublicSettings {
  whatsapp_number: string;
  messenger_page_id: string;
  ga4_measurement_id: string;
  meta_pixel_id: string;
  app_links: { android: string; ios: string };
  social_links: { facebook: string; instagram: string; youtube: string; tiktok: string };
  features: FeatureFlags;
  social_login: { google_client_id: string; facebook_app_id: string };
  /** Raw key/value map, for settings that are not modelled above. */
  raw: Readonly<Record<string, unknown>>;
}

export const DEFAULT_SETTINGS: PublicSettings = {
  whatsapp_number: '',
  messenger_page_id: '',
  ga4_measurement_id: '',
  meta_pixel_id: '',
  app_links: { android: '', ios: '' },
  social_links: { facebook: '', instagram: '', youtube: '', tiktok: '' },
  features: { image_search: false, compare: false, messenger_chat: false },
  social_login: { google_client_id: '', facebook_app_id: '' },
  raw: {},
};

type Dict = Record<string, unknown>;

const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Pick string values for the given keys from an untrusted object. */
function strings<T extends Record<string, string>>(defaults: T, source: unknown): T {
  const src = isDict(source) ? source : {};
  return Object.fromEntries(Object.keys(defaults).map((k) => [k, str(src[k])])) as T;
}

/** Validate the untrusted settings payload into a fully-populated, typed object. */
export function normalizeSettings(raw: unknown): PublicSettings {
  if (!isDict(raw)) return DEFAULT_SETTINGS;
  const features = isDict(raw['features']) ? raw['features'] : {};
  return {
    whatsapp_number: str(raw['whatsapp_number']),
    messenger_page_id: str(raw['messenger_page_id']),
    ga4_measurement_id: str(raw['ga4_measurement_id']),
    meta_pixel_id: str(raw['meta_pixel_id']),
    app_links: strings(DEFAULT_SETTINGS.app_links, raw['app_links']),
    social_links: strings(DEFAULT_SETTINGS.social_links, raw['social_links']),
    features: {
      image_search: features['image_search'] === true,
      compare: features['compare'] === true,
      messenger_chat: features['messenger_chat'] === true,
    },
    social_login: strings(DEFAULT_SETTINGS.social_login, raw['social_login']),
    raw: { ...raw },
  };
}

/** Loaded once per app (server and browser); falls back to defaults if the call fails. */
@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly brandStore = inject(BrandStore);
  private readonly settings$ = inject(PageData)
    .handOver('settings', inject(Api).get<unknown>('/settings/public'))
    .pipe(
      map(normalizeSettings),
      catchError(() => of(DEFAULT_SETTINGS)),
      tap((settings) => this.brandStore.load(settings.raw['store'])),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

  readonly settings = toSignal(this.settings$, { initialValue: DEFAULT_SETTINGS });
  /** The shop's name, contacts, logo and search texts. */
  readonly brand = this.brandStore.brand;
}
