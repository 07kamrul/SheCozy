import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  Injectable,
  InjectionToken,
  PLATFORM_ID,
  REQUEST,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';

import { BrandStore } from './brand';
import { BN } from './i18n/bn';
import { EN, MessageKey } from './i18n/en';
import { Locale, Message, localDigits } from './i18n/message';
import { BrowserStorage } from './storage';

export type { Locale } from './i18n/message';
export const LOCALE_KEY = 'sc_lang';
/** For an app in one language, whatever the shopper chose: the staff admin shares the shop's cookies. */
export const FIXED_LOCALE = new InjectionToken<Locale>('FIXED_LOCALE');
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

/** What fills the blanks of a text. Numbers get the digits of the language; an order code stays as it is. */
export type Params = Readonly<Record<string, string | number>>;

/** A text of the catalog in both languages, for a page title and whatever else must follow the language. */
export function messageOf(key: MessageKey): Message {
  return { en: EN[key], bn: BN[key] };
}

export function translate(locale: Locale, text: MessageKey | Message, params?: Params): string {
  const { en, bn } = typeof text === 'string' ? messageOf(text) : text;
  const template = (locale === 'bn' && bn) || en;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (blank, name: string) => {
    const value = params[name] ?? blank;
    return typeof value === 'number' ? localDigits(value, locale) : value;
  });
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

  /** A text of the catalog, or one that a page brings itself. `{store}` is always the shop's name. */
  t(text: MessageKey | Message, params?: Params): string {
    return translate(this._locale(), text, { store: this.storeName(), ...params });
  }

  /** A text that comes in both languages, or words of staff, who chose the language themselves. */
  say(text: string | Message): string {
    return typeof text === 'string' ? text : this.t(text);
  }

  /** A number in the digits of the active language. */
  num(value: string | number): string {
    return localDigits(value, this._locale());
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
    const fixed = inject(FIXED_LOCALE, { optional: true });
    if (fixed) return fixed;
    const request = inject(REQUEST, { optional: true });
    if (request) return parseLocale(readCookie(request.headers.get('cookie'), LOCALE_KEY));
    if (!this.isBrowser) return 'en';
    return parseLocale(readCookie(this.doc.cookie, LOCALE_KEY) ?? this.storage.get(LOCALE_KEY));
  }
}
