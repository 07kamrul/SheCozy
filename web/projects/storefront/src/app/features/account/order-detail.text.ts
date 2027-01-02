import { Message } from '../../core/i18n/message';

export const ORDER_DETAIL_TEXT = {
  back: { en: 'All orders', bn: 'সব অর্ডার' },
  paymentSummary: { en: 'Payment summary', bn: 'পেমেন্টের হিসাব' },
  reorder: { en: 'Reorder items', bn: 'আবার অর্ডার করুন' },

  cancel: { en: 'Cancel order', bn: 'অর্ডার বাতিল করুন' },
  cancelTitle: { en: 'Cancel this order?', bn: 'অর্ডারটি বাতিল করবেন?' },
  reason: { en: 'Reason', bn: 'কারণ' },
  cancelExample: { en: 'e.g. ordered the wrong size', bn: 'যেমন: ভুল সাইজ অর্ডার করেছি' },
  confirmCancel: { en: 'Confirm cancellation', bn: 'বাতিল নিশ্চিত করুন' },
  keep: { en: 'Keep order', bn: 'অর্ডারটি রাখুন' },
  needsReason: {
    en: 'Please tell us why you are cancelling.',
    bn: 'কেন বাতিল করছেন, তা লিখুন।',
  },
  cancelled: { en: 'Your order has been cancelled.', bn: 'আপনার অর্ডার বাতিল হয়েছে।' },

  askReturn: { en: 'Request return or exchange', bn: 'রিটার্ন বা এক্সচেঞ্জ করুন' },
  returnTitle: { en: 'Return or exchange', bn: 'রিটার্ন বা এক্সচেঞ্জ' },
  returnRules: {
    en: "Requests are accepted within 3 days of delivery. Panties can't be returned for hygiene reasons.",
    bn: 'ডেলিভারির ৩ দিনের মধ্যে জানাতে হবে। স্বাস্থ্যগত কারণে প্যান্টি ফেরত নেওয়া হয় না।',
  },
  want: { en: 'I want a', bn: 'আমি চাই' },
  exchange: { en: 'Exchange (different size)', bn: 'এক্সচেঞ্জ (অন্য সাইজ)' },
  refund: { en: 'Refund', bn: 'টাকা ফেরত' },
  returnDetails: { en: 'Details (optional)', bn: 'বিস্তারিত (ঐচ্ছিক)' },
  submitReturn: { en: 'Submit request', bn: 'অনুরোধ পাঠান' },
  needsItem: {
    en: 'Choose at least one item and quantity.',
    bn: 'অন্তত একটি পণ্য ও তার পরিমাণ বেছে নিন।',
  },
  returnSent: {
    en: "Request {code} submitted. We'll contact you shortly.",
    bn: 'আপনার অনুরোধ {code} পেয়েছি। শিগগিরই আপনার সঙ্গে যোগাযোগ করব।',
  },

  reviewPrompt: { en: 'Rate your items', bn: 'পণ্যগুলোর রিভিউ দিন' },
  writeReview: { en: 'Write a review', bn: 'রিভিউ লিখুন' },
  reviewTitle: { en: 'Review {name}', bn: 'রিভিউ: {name}' },
  rating: { en: 'Rating', bn: 'রেটিং' },
  stars: { en: '{count} stars', bn: '{count} তারা' },
  reviewExample: {
    en: 'How was the fit, fabric and comfort?',
    bn: 'ফিটিং, কাপড় ও আরাম কেমন লেগেছে?',
  },
  submitReview: { en: 'Submit review', bn: 'রিভিউ পাঠান' },
  reviewSent: {
    en: 'Thanks! Your review will appear after moderation.',
    bn: 'ধন্যবাদ! যাচাইয়ের পর আপনার রিভিউ দেখানো হবে।',
  },
} as const satisfies Record<string, Message>;
