import { Message } from '../../core/i18n/message';

export const ORDER_SUCCESS_TEXT = {
  pageTitle: { en: 'Order confirmed', bn: 'অর্ডার গৃহীত হয়েছে' },
  thanks: { en: 'Thank you for your order!', bn: 'অর্ডারের জন্য ধন্যবাদ!' },
  order: { en: 'Order', bn: 'অর্ডার' },
  packed: {
    en: 'Packed discreetly in a plain box',
    bn: 'সাধারণ বাক্সে, গোপনীয়ভাবে প্যাক করা',
  },
  next: {
    en: "We'll call or SMS you to confirm, then pack your order in plain, confidential packaging.",
    bn: 'নিশ্চিত করতে আমরা ফোন বা এসএমএস করব। তারপর আপনার অর্ডার সাধারণ বাক্সে গোপনীয়ভাবে প্যাক করব।',
  },
  status: { en: 'Status:', bn: 'অবস্থা:' },
  payment: { en: 'Payment:', bn: 'পেমেন্ট:' },
  deliverTo: { en: 'Deliver to:', bn: 'ডেলিভারি ঠিকানা:' },
} as const satisfies Record<string, Message>;
