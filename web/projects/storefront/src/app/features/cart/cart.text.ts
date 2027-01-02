import { Message } from '../../core/i18n/message';

export const CART_TEXT = {
  pageTitle: { en: 'Shopping cart', bn: 'শপিং ব্যাগ' },
  one: { en: '1 item in your bag', bn: 'আপনার ব্যাগে ১টি পণ্য আছে' },
  many: { en: '{count} items in your bag', bn: 'আপনার ব্যাগে {count}টি পণ্য আছে' },
  deliveryLater: { en: 'Calculated at checkout', bn: 'চেকআউটে হিসাব হবে' },
  estimated: { en: 'Estimated Total', bn: 'আনুমানিক সর্বমোট' },
  promise: {
    en: 'Discreetly packed in an unmarked plain box with Cash on Delivery nationwide.',
    bn: 'সাধারণ বাক্সে গোপনীয়ভাবে প্যাক করা, বাইরে কিছু লেখা থাকে না। সারা দেশে ক্যাশ অন ডেলিভারি।',
  },
} as const satisfies Record<string, Message>;
