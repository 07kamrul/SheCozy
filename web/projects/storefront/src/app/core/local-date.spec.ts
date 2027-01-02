import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { I18nStore } from './i18n.store';
import { LocalDatePipe, localDate } from './local-date';

const AFTERNOON = '2027-01-02T15:45:00';

describe('localDate', () => {
  it('writes a day, with the time where it matters', () => {
    expect(localDate(AFTERNOON, 'en')).toBe('2 Jan 2027');
    expect(localDate(AFTERNOON, 'en', 'long')).toBe('2 January 2027');
    expect(localDate(AFTERNOON, 'en', 'time')).toBe('2 Jan 2027, 3:45 PM');
  });

  it('writes the same in Bangla', () => {
    expect(localDate(AFTERNOON, 'bn')).toBe('২ জানুয়ারি ২০২৭');
    expect(localDate(AFTERNOON, 'bn', 'long')).toBe('২ জানুয়ারি ২০২৭');
    expect(localDate(AFTERNOON, 'bn', 'time')).toBe('২ জানুয়ারি ২০২৭, বিকেল ৩:৪৫');
  });

  it.each([
    ['00', '12:05 AM', 'রাত ১২:০৫'],
    ['04', '4:05 AM', 'ভোর ৪:০৫'],
    ['06', '6:05 AM', 'সকাল ৬:০৫'],
    ['12', '12:05 PM', 'দুপুর ১২:০৫'],
    ['15', '3:05 PM', 'বিকেল ৩:০৫'],
    ['18', '6:05 PM', 'সন্ধ্যা ৬:০৫'],
    ['20', '8:05 PM', 'রাত ৮:০৫'],
  ])('names the part of the day at %s:05', (hour, english, bangla) => {
    const time = (locale: 'en' | 'bn'): string =>
      localDate(`2026-09-30T${hour}:05:00`, locale, 'time').split(', ')[1];
    expect(time('en')).toBe(english);
    expect(time('bn')).toBe(bangla);
  });

  it('writes nothing for a missing or unreadable date', () => {
    expect([localDate(null, 'en'), localDate('', 'bn'), localDate('soon', 'bn')]).toEqual([
      '',
      '',
      '',
    ]);
  });

  it('follows the language of the shopper in a template', () => {
    const pipe = TestBed.runInInjectionContext(() => new LocalDatePipe());
    expect(pipe.transform(AFTERNOON)).toBe('2 Jan 2027');
    TestBed.inject(I18nStore).set('bn');
    expect(pipe.transform(AFTERNOON)).toBe('২ জানুয়ারি ২০২৭');
  });
});
