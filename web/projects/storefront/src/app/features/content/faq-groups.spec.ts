import { describe, expect, it } from 'vitest';

import { FaqGroup } from '../../core/api.types';
import { Locale, translate } from '../../core/i18n.store';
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
  t: (key: Parameters<typeof translate>[1]) => translate(locale, key),
});

describe('faqsIn', () => {
  it('leaves the FAQ as it is in English', () => {
    expect(faqsIn(groups, language('en'))).toEqual(groups);
  });

  it('shows Bangla questions, answers and group names', () => {
    const [orders] = faqsIn(groups, language('bn'));

    expect(orders.group).toBe('অর্ডার ও পেমেন্ট');
    expect(orders.items[0].question_en).toBe('টাকা দেব কীভাবে?');
    expect(orders.items[0].answer_en).toBe('<p>ক্যাশ অন ডেলিভারি।</p>');
  });

  it('falls back to English where nothing was translated', () => {
    const giftCards = faqsIn(groups, language('bn'))[1];

    expect(giftCards.group).toBe('Gift cards');
    expect(giftCards.items[0].question_en).toBe('How can I pay?');
  });
});
