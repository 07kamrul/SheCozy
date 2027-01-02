import { SizeChart, SizeChartTab } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { localDigits } from '../../core/i18n/message';

type Language = Pick<I18nStore, 'locale' | 'pick'>;
type Words = SizeChart['content']['words_bn'];
type Cell = string | number;

/** A measure has an inch mark. A size has none and stays as it is on the label. */
const INCH = /["”″]/;

function inBangla(cell: Cell, words: Words): Cell {
  const text = String(cell);
  return words?.[text] || (INCH.test(text) ? localDigits(text, 'bn') : cell);
}

/**
 * The table of a size chart in the active language. Both languages read the numbers from the same rows, so
 * staff correct them once. They type the chart as JSON: a part that is missing or does not fit is left out.
 */
export function tableIn(tab: SizeChartTab, language: Language, words?: Words): SizeChartTab {
  const isBangla = language.locale() === 'bn';
  const { columns, columns_bn: columnsBn, rows } = tab;
  return {
    title: language.pick(tab.title, tab.title_bn),
    columns: isBangla && columnsBn?.length === columns?.length ? columnsBn : columns,
    rows: isBangla ? rows?.map((row) => row.map((cell) => inBangla(cell, words))) : rows,
    note: tab.note && language.pick(tab.note, tab.note_bn),
  };
}
