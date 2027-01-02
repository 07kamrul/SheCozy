import { Message } from '../../core/i18n/message';

export const NOTIFICATIONS_TEXT = {
  markAll: { en: 'Mark all read', bn: 'সব পঠিত হিসেবে চিহ্নিত করুন' },
  failed: { en: 'Could not load notifications.', bn: 'নোটিফিকেশন লোড করা যায়নি।' },
  unread: { en: '(unread)', bn: '(অপঠিত)' },
  none: { en: 'No notifications yet', bn: 'এখনো কোনো নোটিফিকেশন নেই' },
  noneText: { en: 'Order updates will show up here.', bn: 'অর্ডারের খবর এখানে দেখতে পাবেন।' },
} as const satisfies Record<string, Message>;
