import { Message } from '../../core/i18n/message';

export const APP_TEXT = {
  title: { en: 'Get the {store} app', bn: '{store} অ্যাপ নিন' },
  description: {
    en: 'Install the {store} app on Android, iPhone or your desktop.',
    bn: 'অ্যান্ড্রয়েড, আইফোন বা কম্পিউটারে {store} অ্যাপ ইনস্টল করুন।',
  },
  about: {
    en: 'Faster shopping and order updates from your phone.',
    bn: 'ফোন থেকেই দ্রুত কেনাকাটা ও অর্ডারের খবর।',
  },
  install: { en: 'Install on this device', bn: 'এই ডিভাইসে ইনস্টল করুন' },
  /** The menus of the phone name these entries in their own language, so both are given. */
  how: {
    en: 'You can add {store} to your home screen from your browser menu (Share → Add to Home Screen on iPhone, ⋮ → Install app on Android and desktop Chrome).',
    bn: 'ব্রাউজারের মেনু থেকে {store} হোম স্ক্রিনে যোগ করতে পারেন (আইফোনে শেয়ার → Add to Home Screen, অ্যান্ড্রয়েড ও কম্পিউটারের ক্রোমে ⋮ → Install app)।',
  },
} as const satisfies Record<string, Message>;
