import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nStore } from './i18n.store';
import { Locale, Message, localDigits } from './i18n/message';

const MONTHS: readonly Message[] = [
  { en: 'January', bn: 'জানুয়ারি' },
  { en: 'February', bn: 'ফেব্রুয়ারি' },
  { en: 'March', bn: 'মার্চ' },
  { en: 'April', bn: 'এপ্রিল' },
  { en: 'May', bn: 'মে' },
  { en: 'June', bn: 'জুন' },
  { en: 'July', bn: 'জুলাই' },
  { en: 'August', bn: 'আগস্ট' },
  { en: 'September', bn: 'সেপ্টেম্বর' },
  { en: 'October', bn: 'অক্টোবর' },
  { en: 'November', bn: 'নভেম্বর' },
  { en: 'December', bn: 'ডিসেম্বর' },
];

/** `short` is "2 Jan 2027", `long` is "2 January 2027" and `time` is "2 Jan 2027, 3:45 PM". */
export type DateStyle = 'short' | 'long' | 'time';

/** Bangla names the part of the day where English writes AM or PM. */
export function partOfDay(hour: number): string {
  if (hour < 4 || hour >= 20) return 'রাত';
  if (hour < 6) return 'ভোর';
  if (hour < 12) return 'সকাল';
  if (hour < 15) return 'দুপুর';
  return hour < 18 ? 'বিকেল' : 'সন্ধ্যা';
}

function timeOf(date: Date, locale: Locale): string {
  const hour = date.getHours();
  const time = `${hour % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
  return locale === 'bn' ? `${partOfDay(hour)} ${time}` : `${time} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** A date as the language writes it. Bangla has no short names for the months. */
export function localDate(
  value: string | null | undefined,
  locale: Locale,
  style: DateStyle = 'short',
): string {
  const date = new Date(value ?? '');
  if (Number.isNaN(date.getTime())) return '';
  const month = MONTHS[date.getMonth()][locale];
  const name = locale === 'en' && style !== 'long' ? month.slice(0, 3) : month;
  const day = `${date.getDate()} ${name} ${date.getFullYear()}`;
  return localDigits(style === 'time' ? `${day}, ${timeOf(date, locale)}` : day, locale);
}

/** `{{ order.created_at | localDate: 'time' }}` */
@Pipe({ name: 'localDate', pure: false })
export class LocalDatePipe implements PipeTransform {
  private readonly i18n = inject(I18nStore);

  transform(value: string | null | undefined, style?: DateStyle): string {
    return localDate(value, this.i18n.locale(), style);
  }
}
