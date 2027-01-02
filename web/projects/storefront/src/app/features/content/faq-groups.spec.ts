import { describe, expect, it } from 'vitest';

import { FaqGroup } from '../../core/api.types';
import { Locale } from '../../core/i18n.store';
import { faqsIn } from './faq-groups';

const item = {
  id: 1,
  question_en: 'How can I pay?',
  answer_en: '<p>Cash on delivery.</p>',
  question_bn: 'টাকা দেব কীভাবে?',
  answer_bn: '<p>ক্যাশ অন ডেলিভারি।</p>',
};
const groups: FaqGroup[] = [
  { group: 'Orders & payment', items: [item] },
  { group: 'Gift cards', items: [{ ...item, id: 2, question_bn: null, answer_bn: null }] },
];

const language = (locale: Locale) => ({
  pick: (en: string, bn?: string | null) => (locale === 'bn' && bn ? bn : en),
});

describe('faqsIn', () => {
  it('shows the FAQ in English', () => {
    const { question_en: question, answer_en: answer } = item;
    expect(faqsIn(groups, language('en'))).toEqual([
      { group: 'Orders & payment', items: [{ id: 1, question, answer }] },
      { group: 'Gift cards', items: [{ id: 2, question, answer }] },
    ]);
  });

  it('shows Bangla questions, answers and group names', () => {
    const [orders] = faqsIn(groups, language('bn'));

    expect(orders.group).toBe('অর্ডার ও পেমেন্ট');
    expect(orders.items[0].question).toBe('টাকা দেব কীভাবে?');
    expect(orders.items[0].answer).toBe('<p>ক্যাশ অন ডেলিভারি।</p>');
  });

  it.each([
    ['General', 'সাধারণ প্রশ্ন'],
    ['orders', 'অর্ডার ও পেমেন্ট'],
    ['delivery', 'ডেলিভারি'],
    ['Sizing', 'সাইজ ও ফিটিং'],
    ['Returns', 'রিটার্ন ও এক্সচেঞ্জ'],
  ])('knows the group "%s", which the admin suggests', (group, bangla) => {
    const named = (locale: Locale): string =>
      faqsIn([{ group, items: [] }], language(locale))[0].group;

    expect([named('en'), named('bn')]).toEqual([group, bangla]);
  });

  it('falls back to English where nothing was translated', () => {
    const giftCards = faqsIn(groups, language('bn'))[1];

    expect(giftCards.group).toBe('Gift cards');
    expect(giftCards.items[0].question).toBe('How can I pay?');
  });
});
