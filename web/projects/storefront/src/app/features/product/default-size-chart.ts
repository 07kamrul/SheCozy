import { SizeChartTab } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';

/** Exact brashopbd.com 3-tab Size Guide (Bra Size, Panty Size, Nighty Size) in inches, localized EN/BN. */
export function defaultSizeChart(i18n: I18nStore): readonly SizeChartTab[] {
  const bn = i18n.locale() === 'bn';
  return [
    {
      title: i18n.t('sizeChart.bra'),
      columns: [
        bn ? 'আলফা সাইজ' : 'Alpha Size',
        bn ? 'আন্ডার বাস্ট (ইঞ্চি)' : 'Under Bust (Inch)',
        bn ? 'ওভার বাস্ট (ইঞ্চি)' : 'Over Bust (Inch)',
      ],
      rows: [
        ['32 / 70', 'S', '26"–28"', '31"–33"'],
        ['34 / 75', 'M', '28"–30"', '33"–35"'],
        ['36 / 80', 'L', '30"–32"', '35"–37"'],
        ['38 / 85', 'XL', '32"–34"', '37"–39"'],
        ['40 / 90', '2XL', '34"–36"', '39"–41"'],
        ['42 / 95', '3XL', '36"–38"', '41"–43"'],
        [bn ? 'ফ্রি সাইজ (টিনএজার/স্ট্রেচেবল)' : 'Free Size (Teenager/Stretchable)', 'Free', '26"–34"', '30"–38"'],
      ],
      note: i18n.t('sizeChart.braNote'),
    },
    {
      title: i18n.t('sizeChart.panty'),
      columns: [bn ? 'কোমর (ইঞ্চি)' : 'Waist (Inch)', bn ? 'হিপ (ইঞ্চি)' : 'Hip (Inch)'],
      rows: [
        ['S', '25"–27"', '34"–36"'],
        ['M', '28"–30"', '37"–39"'],
        ['L', '31"–33"', '40"–42"'],
        ['XL', '34"–36"', '43"–45"'],
        ['XXL', '37"–39"', '46"–48"'],
        [bn ? 'ফ্রি সাইজ' : 'Free Size', '26"–36" Stretchable', '35"–44"'],
      ],
      note: i18n.t('sizeChart.pantyNote'),
    },
    {
      title: i18n.t('sizeChart.night'),
      columns: [
        bn ? 'ব্রা সাইজ ফিট' : 'Bra Size Fit',
        bn ? 'বডি (ইঞ্চি)' : 'Chest (Inch)',
        bn ? 'লম্বা (ইঞ্চি)' : 'Length (Inch)',
      ],
      rows: [
        ['M', '34', '36"–38"', '52"–54"'],
        ['L', '36', '38"–40"', '53"–55"'],
        ['XL', '38', '40"–42"', '54"–56"'],
        ['XXL', '40–42', '42"–44"', '55"–56"'],
        [bn ? 'ফ্রি সাইজ স্ট্রেচেবল' : 'Free Size Stretchable', '32–38 Fits', '32"–40"', '52"–55"'],
      ],
      note: i18n.t('sizeChart.nightNote'),
    },
  ];
}
