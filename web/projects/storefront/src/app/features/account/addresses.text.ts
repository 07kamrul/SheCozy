import { Message } from '../../core/i18n/message';

export const ADDRESSES_TEXT = {
  pageTitle: { en: 'My addresses', bn: 'আমার ঠিকানা' },
  title: { en: 'Saved addresses', bn: 'সেভ করা ঠিকানা' },
  failed: { en: 'Could not load your addresses.', bn: 'আপনার ঠিকানাগুলো লোড করা যায়নি।' },
  none: {
    en: 'No saved addresses yet. Add one for faster checkout.',
    bn: 'এখনো কোনো ঠিকানা সেভ করা নেই। একটি যোগ করুন, চেকআউট দ্রুত হবে।',
  },

  add: { en: '+ Add new address', bn: '+ নতুন ঠিকানা যোগ করুন' },
  addTitle: { en: 'Add a delivery address', bn: 'ডেলিভারি ঠিকানা যোগ করুন' },
  editTitle: { en: 'Edit address', bn: 'ঠিকানা এডিট করুন' },
  kind: { en: 'Kind of address', bn: 'ঠিকানার ধরন' },
  name: { en: 'Recipient name *', bn: 'প্রাপকের নাম *' },
  phone: { en: 'Mobile *', bn: 'মোবাইল নম্বর *' },
  areaStays: {
    en: 'The delivery area stays the same.',
    bn: 'ডেলিভারি এলাকা আগেরটাই থাকবে।',
  },
  changeArea: { en: 'Change area', bn: 'এলাকা বদলান' },
  address: { en: 'Full address *', bn: 'সম্পূর্ণ ঠিকানা *' },
  landmark: { en: 'Landmark', bn: 'কাছের পরিচিত জায়গা' },
  makeDefault: { en: 'Make this my default address', bn: 'এটি আমার ডিফল্ট ঠিকানা করুন' },
  save: { en: 'Save address', bn: 'ঠিকানা সেভ করুন' },
  cancel: { en: 'Cancel', bn: 'বাতিল' },
  saved: { en: 'Address saved', bn: 'ঠিকানা সেভ হয়েছে' },

  default: { en: 'Default', bn: 'ডিফল্ট' },
  near: { en: 'near {place}', bn: 'কাছাকাছি: {place}' },
  phoneOf: { en: 'Phone: {phone}', bn: 'ফোন: {phone}' },
  setDefault: { en: 'Set as default', bn: 'ডিফল্ট করুন' },
  edit: { en: 'Edit', bn: 'এডিট করুন' },
  remove: { en: 'Remove', bn: 'মুছে ফেলুন' },
} as const satisfies Record<string, Message>;
