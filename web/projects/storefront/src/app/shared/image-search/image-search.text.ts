import { Message } from '../../core/i18n/message';

export const IMAGE_SEARCH_TEXT = {
  title: { en: 'Search by image', bn: 'ছবি দিয়ে খুঁজুন' },
  about: {
    en: 'Find what you love with better prices by using an image search',
    bn: 'ছবি দিয়ে পছন্দের পণ্য সহজেই খুঁজে নিন',
  },
  drag: { en: 'Drag an image here', bn: 'ছবি এখানে টেনে আনুন' },
  upload: { en: 'Upload a photo', bn: 'ছবি আপলোড করুন' },
  camera: { en: 'Take a photo', bn: 'ছবি তুলুন' },
  paste: {
    en: '*For a quick search hit CTRL+V to paste an image into the search box',
    bn: '*দ্রুত খুঁজতে CTRL+V চেপে ছবি পেস্ট করুন',
  },
  preparing: { en: 'Preparing your photo…', bn: 'ছবি তৈরি হচ্ছে…' },
  cropHint: {
    en: 'Drag the box to focus on the item you want to find.',
    bn: 'যে পণ্য খুঁজছেন, বাক্সটি টেনে তার ওপর আনুন।',
  },
  cropArea: {
    en: 'Crop area. Drag the rectangle or its corners to choose what to search for.',
    bn: 'ছবির অংশ। কী খুঁজবেন তা বেছে নিতে বাক্স বা তার কোনা টানুন।',
  },
  chooseAnother: { en: 'Choose another', bn: 'অন্য ছবি বাছুন' },
  find: { en: 'Find similar products', bn: 'একই রকম পণ্য খুঁজুন' },
  searching: { en: 'Searching…', bn: 'খোঁজা হচ্ছে…' },
  none: {
    en: 'We could not find similar products. Try a clearer photo or crop closer to the item.',
    bn: 'একই রকম পণ্য পাওয়া যায়নি। আরও পরিষ্কার ছবি দিন, অথবা পণ্যের কাছাকাছি অংশ বেছে নিন।',
  },
  searchAnother: { en: 'Search another photo', bn: 'অন্য ছবি দিয়ে খুঁজুন' },
} as const satisfies Record<string, Message>;

/** Friendly text for photos that cannot be searched with. */
export const PHOTO_PROBLEMS = {
  type: {
    en: 'Please choose a JPEG, PNG or WebP photo.',
    bn: 'JPEG, PNG বা WebP ছবি বেছে নিন।',
  },
  size: {
    en: 'That photo is too large. Please choose one under 20 MB.',
    bn: 'ছবিটি বেশি বড়। ২০ MB-এর চেয়ে ছোট একটি ছবি বেছে নিন।',
  },
  unreadable: {
    en: 'We could not read that photo. Please try a different one.',
    bn: 'ছবিটি পড়া যায়নি। অন্য একটি দিন।',
  },
} as const satisfies Record<string, Message>;

/** Friendly text for the failures the image-search endpoint can return, by HTTP status. */
export const SEARCH_PROBLEMS: Readonly<Record<number, Message>> = {
  0: {
    en: 'Network error. Check your connection and try again.',
    bn: 'নেটওয়ার্কে সমস্যা হয়েছে। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
  },
  413: {
    en: 'That photo is too large. Try a smaller one or crop it.',
    bn: 'ছবিটি বেশি বড়। ছোট একটি দিন, অথবা শুধু দরকারি অংশ বেছে নিন।',
  },
  415: {
    en: 'That image format is not supported. Use a JPEG, PNG or WebP photo.',
    bn: 'এই ধরনের ছবি দিয়ে খোঁজা যায় না। JPEG, PNG বা WebP ছবি দিন।',
  },
  429: {
    en: 'Too many photo searches. Please wait a minute and try again.',
    bn: 'অল্প সময়ে অনেকবার ছবি দিয়ে খোঁজা হয়েছে। এক মিনিট পরে আবার চেষ্টা করুন।',
  },
};

export const SEARCH_UNAVAILABLE: Message = {
  en: 'Photo search is unavailable right now. Please try again later.',
  bn: 'ছবি দিয়ে খোঁজা এখন বন্ধ আছে। পরে আবার চেষ্টা করুন।',
};
