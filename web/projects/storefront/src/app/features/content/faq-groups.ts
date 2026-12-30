import { FaqGroup } from '../../core/api.types';
import { MessageKey } from '../../core/i18n/en';

/** Translations for the group names the shop starts with (backend: content/starter/faqs.py). */
const GROUP_NAMES: Readonly<Record<string, MessageKey>> = {
  'Orders & payment': 'faq.orders',
  Delivery: 'faq.delivery',
  'Sizes & fit': 'faq.sizes',
  'Returns & exchanges': 'faq.returns',
};

interface Language {
  pick(en: string, bn?: string | null): string;
  t(key: MessageKey): string;
}

/** The FAQ with its texts in the active language. Group names staff made up are shown as typed. */
export function faqsIn(groups: readonly FaqGroup[], language: Language): FaqGroup[] {
  return groups.map(({ group, items }) => ({
    group: group in GROUP_NAMES ? language.t(GROUP_NAMES[group]) : group,
    items: items.map((item) => ({
      ...item,
      question_en: language.pick(item.question_en, item.question_bn),
      answer_en: language.pick(item.answer_en, item.answer_bn),
    })),
  }));
}
