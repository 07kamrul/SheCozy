import { TestBed } from '@angular/core/testing';

import { SizeChartTab } from '../../core/api.types';
import { I18nStore, Locale } from '../../core/i18n.store';
import { defaultSizeChart } from './default-size-chart';

describe('defaultSizeChart', () => {
  function chart(locale: Locale): readonly SizeChartTab[] {
    const i18n = TestBed.inject(I18nStore);
    i18n.set(locale);
    return defaultSizeChart(i18n);
  }

  it('has a table for bras, panties and nightwear', () => {
    const [bra, panty, night] = chart('en');
    expect([bra, panty, night].map(({ title }) => title)).toEqual(['Bras', 'Panties', 'Nightwear']);
    expect(bra.rows[0]).toEqual(['32 / 70', 'S', '26"–28"', '31"–33"']);
    expect(panty.rows.at(-1)).toEqual(['Free Size', '26"–36" Stretchable', '35"–44"']);
  });

  it('writes the measures in Bangla and leaves the sizes as they are on the label', () => {
    const [bra, panty, night] = chart('bn');
    expect(bra.rows[0]).toEqual(['32 / 70', 'S', '২৬"–২৮"', '৩১"–৩৩"']);
    expect(bra.rows.at(-1)?.slice(1)).toEqual(['ফ্রি', '২৬"–৩৪"', '৩০"–৩৮"']);
    expect(panty.rows.at(-1)).toEqual(['ফ্রি সাইজ', '২৬"–৩৬" স্ট্রেচেবল', '৩৫"–৪৪"']);
    expect(night.rows[0]).toEqual(['M', '34', '৩৬"–৩৮"', '৫২"–৫৪"']);
    expect(night.rows.at(-1)?.[1]).toBe('32–38 সাইজে মানায়');
    expect([bra.columns.at(-1), night.columns[1]]).toEqual(['বুকের ভরাট অংশ (ইঞ্চি)', 'বুক (ইঞ্চি)']);
    const words = [bra, panty, night].flatMap(({ title, columns, note }) => [
      title,
      ...columns,
      note,
    ]);
    expect(words.join(' ')).not.toMatch(/[a-z0-9]/i);
  });
});
