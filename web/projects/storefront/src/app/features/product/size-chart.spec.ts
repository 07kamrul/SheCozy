import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SizeChart, SizeChartTab } from '../../core/api.types';
import { I18nStore, Locale } from '../../core/i18n.store';
import { SizeChartDialogComponent } from './size-chart-dialog';
import { tableIn } from './size-chart';

const PANTY: SizeChartTab = {
  title: 'Panty size',
  title_bn: 'প্যান্টির সাইজ',
  columns: ['Waist (inch)', 'Hip (inch)'],
  columns_bn: ['কোমর (ইঞ্চি)', 'হিপ (ইঞ্চি)'],
  rows: [
    ['M', '26" – 28"', '36" – 38"'],
    ['Free size', '26" – 34"', '34" – 42"'],
  ],
  note: 'Between two sizes? Choose the larger one.',
  note_bn: 'দুই সাইজের মাঝামাঝি হলে বড়টি নিন।',
};
const ROWS_BN = [
  ['M', '২৬" – ২৮"', '৩৬" – ৩৮"'],
  ['ফ্রি সাইজ', '২৬" – ৩৪"', '৩৪" – ৪২"'],
];
const WORDS = { 'Free size': 'ফ্রি সাইজ' };
const CHART: SizeChart = {
  id: 1,
  name: 'Size guide (inch)',
  content: { name_bn: 'সাইজ গাইড (ইঞ্চি)', words_bn: WORDS, tabs: [PANTY] },
};

describe('the size chart of a product', () => {
  const inLocale = (locale: Locale): I18nStore => {
    const i18n = TestBed.inject(I18nStore);
    i18n.set(locale);
    return i18n;
  };

  it('has every text in both languages', () => {
    const { title, columns, rows, note } = PANTY;
    expect(tableIn(PANTY, inLocale('en'), WORDS)).toEqual({ title, columns, rows, note });
    expect(tableIn(PANTY, inLocale('bn'), WORDS)).toEqual({
      title: PANTY.title_bn,
      columns: PANTY.columns_bn,
      rows: ROWS_BN,
      note: PANTY.note_bn,
    });
  });

  it('shows a number that staff corrected in both languages', () => {
    const corrected = { ...PANTY, rows: [['M', '27" – 29"', '37” – 39”']] };
    expect(tableIn(corrected, inLocale('bn'), WORDS).rows).toEqual([
      ['M', '২৭" – ২৯"', '৩৭” – ৩৯”'],
    ]);
  });

  it('is shown as staff typed it where a Bangla text is missing or does not fit the table', () => {
    const own: SizeChartTab = { title: 'Waist', columns: ['Inch'], rows: [['M', 28]] };
    expect(tableIn(own, inLocale('bn'))).toEqual({ ...own, note: undefined });

    const short = { ...PANTY, columns_bn: ['কোমর'] };
    const { columns, rows } = tableIn(short, inLocale('bn'));
    expect([columns, rows[1][0]]).toEqual([PANTY.columns, 'Free size']);
  });

  async function open(
    chart: SizeChart | null,
  ): Promise<ComponentFixture<SizeChartDialogComponent>> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(SizeChartDialogComponent);
    fixture.componentRef.setInput('chart', chart);
    inLocale('bn');
    await fixture.whenStable();
    return fixture;
  }

  it('opens in Bangla on Bangla pages', async () => {
    const root = (await open(CHART)).nativeElement as HTMLElement;

    expect(root.querySelector('h2')?.textContent?.trim()).toBe('সাইজ গাইড (ইঞ্চি)');
    const cells = [...root.querySelectorAll('th, td')].map((cell) => cell.textContent?.trim());
    expect(cells).toEqual(['সাইজ', ...PANTY.columns_bn!, ...ROWS_BN.flat()]);
    expect(root.textContent).toContain(PANTY.note_bn);
  });

  it('keeps the name that staff gave a chart without a Bangla one', async () => {
    const own = { ...CHART, name: 'Shapewear', content: { tabs: [PANTY] } };
    const root = (await open(own)).nativeElement as HTMLElement;

    expect(root.querySelector('h2')?.textContent?.trim()).toBe('Shapewear');
  });

  it('is the usual one of the shop for a product without its own', async () => {
    const root = (await open(null)).nativeElement as HTMLElement;

    expect(root.querySelector('h2')?.textContent?.trim()).toBe('সাইজ চার্ট (ইঞ্চি)');
    expect(root.querySelectorAll('[role=tab]')).toHaveLength(3);
  });
});
