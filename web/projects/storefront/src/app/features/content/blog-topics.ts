import { Message, bothOf } from '../../core/i18n/message';

/** The topics the shop starts with (backend: BLOG_CATEGORIES in app/seed.py). */
const BUILT_IN: readonly Message[] = [
  { en: 'Life Style', bn: 'লাইফস্টাইল' },
  { en: 'Care & Hygiene', bn: 'যত্ন ও পরিচ্ছন্নতা' },
];

/** The name of a topic in both languages. One that staff made up is shown as typed. */
export function topicName(name: string): Message {
  return BUILT_IN.find(({ en }) => en === name) ?? bothOf(name);
}
