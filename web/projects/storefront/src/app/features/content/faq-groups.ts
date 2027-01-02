import { FaqGroup } from '../../core/api.types';

const ORDERS = 'অর্ডার ও পেমেন্ট';
const DELIVERY = 'ডেলিভারি';
const SIZES = 'সাইজ ও ফিটিং';
const RETURNS = 'রিটার্ন ও এক্সচেঞ্জ';

/**
 * Bangla names, by the English one in small letters, of the groups that the shop starts with (backend:
 * content/starter/faqs.py) and of those that the admin form suggests (admin: shared/resource/resources.ts).
 */
const GROUPS_BN: ReadonlyMap<string, string> = new Map([
  ['orders & payment', ORDERS],
  ['orders', ORDERS],
  ['delivery', DELIVERY],
  ['sizes & fit', SIZES],
  ['sizing', SIZES],
  ['returns & exchanges', RETURNS],
  ['returns', RETURNS],
  ['general', 'সাধারণ প্রশ্ন'],
]);

interface Language {
  pick(en: string, bn?: string | null): string;
}

/** Questions of one kind in one language. */
export interface ShownFaqs {
  readonly group: string;
  readonly items: readonly { id: number; question: string; answer: string }[];
}

/** The FAQ with its texts in the active language. Group names staff made up are shown as typed. */
export function faqsIn(groups: readonly FaqGroup[], language: Language): ShownFaqs[] {
  return groups.map(({ group, items }) => ({
    group: language.pick(group, GROUPS_BN.get(group.trim().toLowerCase())),
    items: items.map((item) => ({
      id: item.id,
      question: language.pick(item.question_en, item.question_bn),
      answer: language.pick(item.answer_en, item.answer_bn),
    })),
  }));
}
