import { SizeChartTab } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';

/** Shown for products without a size chart of their own. Every measurement is in inches. */
export function defaultSizeChart(i18n: I18nStore): readonly SizeChartTab[] {
  const free = i18n.t('sizeChart.freeSize');
  return [
    {
      title: i18n.t('sizeChart.bra'),
      columns: [
        i18n.t('sizeChart.underBust'),
        i18n.t('sizeChart.overBust'),
        i18n.t('sizeChart.cup'),
      ],
      rows: [
        ['32', '26–28', '31–33', 'A / B'],
        ['34', '28–30', '33–35', 'B / C'],
        ['36', '30–32', '35–37', 'B / C'],
        ['38', '32–34', '37–39', 'C / D'],
        ['40', '34–36', '39–41', 'C / D'],
        ['42', '36–38', '41–43', 'D'],
      ],
      note: i18n.t('sizeChart.braNote'),
    },
    {
      title: i18n.t('sizeChart.panty'),
      columns: [i18n.t('sizeChart.waist'), i18n.t('sizeChart.hips')],
      rows: [
        ['S', '24–26', '34–36'],
        ['M', '26–28', '36–38'],
        ['L', '28–30', '38–40'],
        ['XL', '30–32', '40–42'],
        ['XXL', '32–35', '42–45'],
        [free, '26–34', '34–42'],
      ],
      note: i18n.t('sizeChart.pantyNote'),
    },
    {
      title: i18n.t('sizeChart.night'),
      columns: [i18n.t('sizeChart.braSize'), i18n.t('sizeChart.chest'), i18n.t('sizeChart.length')],
      rows: [
        ['M', '34', '36–38', '52–54'],
        ['L', '36', '38–40', '53–55'],
        ['XL', '38', '40–42', '54–56'],
        ['XXL', '40–42', '42–44', '55–56'],
        [free, '32–38', '32–40', '52–55'],
      ],
      note: i18n.t('sizeChart.nightNote'),
    },
  ];
}
