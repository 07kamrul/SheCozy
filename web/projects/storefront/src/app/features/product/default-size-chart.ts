import { SizeChartTab } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';

/** Exact brashopbd.com 3-tab Size Guide (Bra Size, Panty Size, Nighty Size) in inches, localized EN/BN. */
export function defaultSizeChart(i18n: I18nStore): readonly SizeChartTab[] {
  const say = (en: string, bn: string): string => i18n.pick(en, bn);
  /** The first cells of a row name the size as its label does. The others are measures. */
  const measured = (names: number, rows: string[][]): string[][] =>
    rows.map((row) => row.map((cell, i) => (i < names ? cell : i18n.num(cell))));
  return [
    {
      title: i18n.t('sizeChart.bra'),
      columns: [
        say('Alpha Size', 'অক্ষরে সাইজ'),
        say('Under Bust (Inch)', 'বুকের নিচের মাপ (ইঞ্চি)'),
        say('Over Bust (Inch)', 'বুকের ভরাট অংশ (ইঞ্চি)'),
      ],
      rows: measured(2, [
        ['32 / 70', 'S', '26"–28"', '31"–33"'],
        ['34 / 75', 'M', '28"–30"', '33"–35"'],
        ['36 / 80', 'L', '30"–32"', '35"–37"'],
        ['38 / 85', 'XL', '32"–34"', '37"–39"'],
        ['40 / 90', '2XL', '34"–36"', '39"–41"'],
        ['42 / 95', '3XL', '36"–38"', '41"–43"'],
        [
          say('Free Size (Teenager/Stretchable)', 'ফ্রি সাইজ (টিনএজার/স্ট্রেচেবল)'),
          say('Free', 'ফ্রি'),
          '26"–34"',
          '30"–38"',
        ],
      ]),
      note: i18n.t('sizeChart.braNote'),
    },
    {
      title: i18n.t('sizeChart.panty'),
      columns: [say('Waist (Inch)', 'কোমর (ইঞ্চি)'), say('Hip (Inch)', 'হিপ (ইঞ্চি)')],
      rows: measured(1, [
        ['S', '25"–27"', '34"–36"'],
        ['M', '28"–30"', '37"–39"'],
        ['L', '31"–33"', '40"–42"'],
        ['XL', '34"–36"', '43"–45"'],
        ['XXL', '37"–39"', '46"–48"'],
        [
          say('Free Size', 'ফ্রি সাইজ'),
          say('26"–36" Stretchable', '26"–36" স্ট্রেচেবল'),
          '35"–44"',
        ],
      ]),
      note: i18n.t('sizeChart.pantyNote'),
    },
    {
      title: i18n.t('sizeChart.night'),
      columns: [
        say('Bra Size Fit', 'ব্রার সাইজ'),
        say('Chest (Inch)', 'বুক (ইঞ্চি)'),
        say('Length (Inch)', 'লম্বা (ইঞ্চি)'),
      ],
      rows: measured(2, [
        ['M', '34', '36"–38"', '52"–54"'],
        ['L', '36', '38"–40"', '53"–55"'],
        ['XL', '38', '40"–42"', '54"–56"'],
        ['XXL', '40–42', '42"–44"', '55"–56"'],
        [
          say('Free Size Stretchable', 'ফ্রি সাইজ স্ট্রেচেবল'),
          say('32–38 Fits', '32–38 সাইজে মানায়'),
          '32"–40"',
          '52"–55"',
        ],
      ]),
      note: i18n.t('sizeChart.nightNote'),
    },
  ];
}
