import { Message } from '../../core/i18n/message';

export const AFFILIATE_TEXT = {
  title: { en: 'Affiliate programme', bn: 'অ্যাফিলিয়েট প্রোগ্রাম' },
  earnPercent: {
    en: 'Earn {percent}% on every delivered order placed through your link.',
    bn: 'আপনার লিংক থেকে করা প্রতিটি অর্ডার ডেলিভারি হলে {percent}% কমিশন পাবেন।',
  },
  earn: {
    en: 'Earn a commission on every delivered order placed through your link.',
    bn: 'আপনার লিংক থেকে করা প্রতিটি অর্ডার ডেলিভারি হলে কমিশন পাবেন।',
  },

  about: { en: 'Tell us a little about yourself', bn: 'আপনার সম্পর্কে একটু জানান' },
  address: { en: 'Full address', bn: 'সম্পূর্ণ ঠিকানা' },
  channel: { en: 'How will you promote the shop?', bn: 'দোকানটির প্রচার কীভাবে করবেন?' },
  channelExample: {
    en: 'e.g. my Facebook page, Instagram, a group of friends…',
    bn: 'যেমন: আমার ফেসবুক পেজ, ইনস্টাগ্রাম, বন্ধুদের গ্রুপ…',
  },
  apply: { en: 'Apply now', bn: 'আবেদন করুন' },
  sending: { en: 'Sending…', bn: 'পাঠানো হচ্ছে…' },
  sent: {
    en: 'Application sent. We will be in touch soon.',
    bn: 'আবেদন পাঠানো হয়েছে। শিগগিরই যোগাযোগ করব।',
  },
  pending: {
    en: 'Thanks for applying! We are reviewing your application and will notify you once it is approved.',
    bn: 'আবেদনের জন্য ধন্যবাদ! আমরা এটি দেখছি। অনুমোদন হলে আপনাকে জানাব।',
  },
  rejected: {
    en: 'Your application was not approved this time. Please contact us if you would like to know more.',
    bn: 'এবার আপনার আবেদনটি অনুমোদন করা যায়নি। আরও জানতে আমাদের সঙ্গে যোগাযোগ করুন।',
  },

  commission: { en: 'Commission', bn: 'কমিশন' },
  deliveredOrders: { en: 'Delivered orders', bn: 'ডেলিভারি হওয়া অর্ডার' },
  sales: { en: 'Sales', bn: 'বিক্রি' },
  link: { en: 'Your referral link', bn: 'আপনার রেফারেল লিংক' },
  linkLabel: { en: 'Affiliate link', bn: 'অ্যাফিলিয়েট লিংক' },
  code: { en: 'Your code:', bn: 'আপনার কোড:' },
  copyFailed: {
    en: 'Could not copy. Select the link and copy it manually.',
    bn: 'কপি করা যায়নি। লিংকটি সিলেক্ট করে নিজে কপি করুন।',
  },
} as const satisfies Record<string, Message>;
