import { Message } from '../../core/i18n/message';

export const ORDERS_TEXT = {
  none: { en: 'No orders yet', bn: 'এখনো কোনো অর্ডার নেই' },
  noneText: {
    en: 'When you place an order it will show up here.',
    bn: 'অর্ডার করলে এখানে দেখতে পাবেন।',
  },
  oneItem: { en: '{count} item', bn: '{count}টি পণ্য' },
  items: { en: '{count} items', bn: '{count}টি পণ্য' },
  total: { en: 'Total:', bn: 'সর্বমোট:' },
  view: { en: 'View order', bn: 'অর্ডার দেখুন' },
  viewCode: { en: 'View order {code}', bn: 'অর্ডার {code} দেখুন' },
} as const satisfies Record<string, Message>;
