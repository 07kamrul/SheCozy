import { Message } from '../../core/i18n/message';

export const PRODUCT_FINDER_TEXT = {
  add: { en: '+ Add', bn: '+ যোগ করুন' },
  cancel: { en: 'Cancel selection', bn: 'বাছাই বাতিল করুন' },
  addToOrder: { en: 'Add to order', bn: 'অর্ডারে যোগ করুন' },
  noMatch: {
    en: 'No visually matching products found.',
    bn: 'এই ছবির মতো কোনো পণ্য পাওয়া যায়নি।',
  },
} as const satisfies Record<string, Message>;
