import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, REQUEST, computed, effect, inject, signal } from '@angular/core';

import { BrandStore } from './brand';
import { BN } from './i18n/bn';
import { EN, MessageKey } from './i18n/en';
import { BrowserStorage } from './storage';

export type Locale = 'en' | 'bn';
export const LOCALE_KEY = 'sc_lang';
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

export function parseLocale(value: string | null | undefined): Locale {
  return value === 'bn' ? 'bn' : 'en';
}

export function readCookie(header: string | null | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  const template = (locale === 'bn' ? BN[key] : undefined) || EN[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => String(params[name] ?? m));
}

/** Active language. Persisted in localStorage and a cookie so the server renders the same language. */
@Injectable({ providedIn: 'root' })
export class I18nStore {
  private readonly doc = inject(DOCUMENT);
  private readonly storage = inject(BrowserStorage);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly brand = inject(BrandStore).brand;

  private readonly _locale = signal<Locale>(this.initial());
  readonly locale = this._locale.asReadonly();

  constructor() {
    effect(() => this.doc.documentElement.setAttribute('lang', this._locale()));
  }

  /** The shop's name in the active language. */
  readonly storeName = computed(() => this.pick(this.brand().name_en, this.brand().name_bn));

  /** `{store}` is always filled with the shop's name. */
  t(key: MessageKey, params?: Readonly<Record<string, string | number>>): string {
    return translate(this._locale(), key, { store: this.storeName(), ...params });
  }

  /** Picks the Bangla variant of an API field when the locale is Bangla and the field exists. */
  pick(en: string, bn?: string | null): string {
    return this._locale() === 'bn' && bn ? bn : en;
  }

  /** Joins words as in a sentence: "Size and Color". */
  list(words: readonly string[]): string {
    return new Intl.ListFormat(this._locale()).format(words);
  }

  set(locale: Locale): void {
    this._locale.set(locale);
    this.storage.set(LOCALE_KEY, locale);
    if (this.isBrowser)
      this.doc.cookie = `${LOCALE_KEY}=${locale}; path=/; max-age=${COOKIE_MAX_AGE_S}; SameSite=Lax`;
  }

  toggle(): void {
    this.set(this._locale() === 'bn' ? 'en' : 'bn');
  }

  private initial(): Locale {
    const request = inject(REQUEST, { optional: true });
    if (request) return parseLocale(readCookie(request.headers.get('cookie'), LOCALE_KEY));
    if (!this.isBrowser) return 'en';
    return parseLocale(readCookie(this.doc.cookie, LOCALE_KEY) ?? this.storage.get(LOCALE_KEY));
  }
}
