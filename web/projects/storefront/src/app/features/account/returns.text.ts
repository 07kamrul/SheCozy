import { Names } from '../../core/format';
import { Message } from '../../core/i18n/message';

export const RETURNS_TEXT = {
  title: { en: 'Returns & exchanges', bn: 'রিটার্ন ও এক্সচেঞ্জ' },
  request: { en: 'Request a return or exchange', bn: 'রিটার্ন বা এক্সচেঞ্জের অনুরোধ' },
  how: {
    en: 'Open the delivered order and choose the items. Requests are accepted within 3 days of delivery.',
    bn: 'ডেলিভারি পাওয়া অর্ডারটি খুলে পণ্য বেছে নিন। ডেলিভারির ৩ দিনের মধ্যে জানাতে হবে।',
  },
  chooseOrder: { en: 'Choose an order', bn: 'অর্ডার বেছে নিন' },
  past: { en: 'Past requests', bn: 'আগের অনুরোধ' },
  order: { en: 'Order', bn: 'অর্ডার' },
  requested: { en: 'Requested {date}', bn: 'অনুরোধের তারিখ: {date}' },
  none: { en: 'You have not made any requests yet.', bn: 'এখনো কোনো অনুরোধ করেননি।' },
} as const satisfies Record<string, Message>;

export const RETURN_TYPES: Names = {
  return: { en: 'Return', bn: 'রিটার্ন' },
  exchange: { en: 'Exchange', bn: 'এক্সচেঞ্জ' },
};

/** In the order of the list that a shopper chooses from. */
export const RETURN_REASONS: Names = {
  wrong_size: { en: 'Wrong size', bn: 'সাইজ ঠিক হয়নি' },
  damaged: { en: 'Damaged / defective', bn: 'ক্ষতিগ্রস্ত বা ত্রুটিপূর্ণ' },
  wrong_item: { en: 'Received wrong item', bn: 'ভুল পণ্য পেয়েছি' },
  other: { en: 'Other', bn: 'অন্য কারণ' },
};

export const RETURN_STATUS: Names = {
  requested: { en: 'Requested', bn: 'অনুরোধ করা হয়েছে' },
  approved: { en: 'Approved', bn: 'অনুমোদিত' },
  rejected: { en: 'Rejected', bn: 'গ্রহণ করা হয়নি' },
  received: { en: 'Received', bn: 'পণ্য পেয়েছি' },
  refunded: { en: 'Refunded', bn: 'টাকা ফেরত দেওয়া হয়েছে' },
  completed: { en: 'Completed', bn: 'সম্পন্ন' },
  closed: { en: 'Closed', bn: 'বন্ধ' },
};
