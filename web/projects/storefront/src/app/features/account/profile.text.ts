import { Message } from '../../core/i18n/message';

export const PROFILE_TEXT = {
  title: { en: 'Profile settings', bn: 'প্রোফাইল সেটিংস' },
  details: { en: 'Personal details', bn: 'ব্যক্তিগত তথ্য' },
  name: { en: 'Full name', bn: 'পুরো নাম' },
  phoneNote: {
    en: "Your login number can't be changed here. Contact support if needed.",
    bn: 'সাইন ইনের নম্বর এখানে বদলানো যায় না। প্রয়োজনে আমাদের সঙ্গে যোগাযোগ করুন।',
  },
  save: { en: 'Save changes', bn: 'পরিবর্তন সেভ করুন' },
  saving: { en: 'Saving…', bn: 'সেভ হচ্ছে…' },
  saved: { en: 'Profile updated', bn: 'প্রোফাইল আপডেট হয়েছে' },
  wrongEmail: {
    en: 'Enter a valid email or leave it blank.',
    bn: 'সঠিক ইমেইল দিন অথবা খালি রাখুন।',
  },
} as const satisfies Record<string, Message>;
