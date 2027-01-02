import { Message } from '../../core/i18n/message';

/** What the two ways to order say: the checkout of the bag and the 1-click order. */
export const CHECKOUT_TEXT = {
  name: { en: 'Full name *', bn: 'পুরো নাম *' },
  namePlaceholder: { en: 'Full Name', bn: 'আপনার পুরো নাম' },
  phone: { en: 'Mobile number *', bn: 'মোবাইল নম্বর *' },
  address: { en: 'Full address *', bn: 'সম্পূর্ণ ঠিকানা *' },
  addressExample: {
    en: 'House, road, flat, area, district',
    bn: 'বাসা, রোড, ফ্ল্যাট, এলাকা, জেলা',
  },
  deliveryCharge: { en: 'Delivery Charge', bn: 'ডেলিভারি চার্জ' },
  noCharge: {
    en: 'Could not calculate delivery. Please try again.',
    bn: 'ডেলিভারি চার্জ হিসাব করা যায়নি। আবার চেষ্টা করুন।',
  },
  placing: { en: 'Placing order…', bn: 'অর্ডার নেওয়া হচ্ছে…' },
  needsCode: { en: 'Enter the code we sent by SMS.', bn: 'এসএমএসে পাঠানো কোডটি লিখুন।' },
  codeSent: {
    en: 'We sent a verification code to your phone.',
    bn: 'আপনার ফোনে একটি ভেরিফিকেশন কোড পাঠানো হয়েছে।',
  },

  emptyText: {
    en: 'Add something you love before checking out.',
    bn: 'চেকআউটের আগে পছন্দের কিছু যোগ করুন।',
  },
  hasAccount: { en: 'Returning customer?', bn: 'আগে থেকেই অ্যাকাউন্ট আছে?' },
  signIn: { en: 'Log in', bn: 'সাইন ইন করুন' },
  details: { en: 'Delivery Details', bn: 'ডেলিভারির তথ্য' },
  newAddress: { en: 'Use a new address', bn: 'নতুন ঠিকানা দিন' },
  shipping: { en: 'Shipping Method', bn: 'শিপিং পদ্ধতি বেছে নিন' },
  payment: { en: 'Payment Method', bn: 'পেমেন্ট পদ্ধতি বেছে নিন' },
  colour: { en: 'Colour', bn: 'রং' },
  privacy: {
    en: '100% Confidential Plain-Box Packaging • We use your details only for your order and its delivery.',
    bn: '১০০% গোপনীয় প্যাকেজিং, সাধারণ বাক্সে • আপনার তথ্য শুধু অর্ডার ও ডেলিভারির কাজে ব্যবহার করা হয়।',
  },
  showSummary: { en: 'Show order summary', bn: 'অর্ডারের সারসংক্ষেপ দেখুন' },
  optionChanged: {
    en: 'Changed to {option}: your choice is only in stock in {other}.',
    bn: 'অপশন বদলে {option} করা হয়েছে। আপনার পছন্দেরটি এখন শুধু “{other}” অপশনে স্টকে আছে।',
  },
  addressFilled: { en: 'Address details auto-filled!', bn: 'ঠিকানার তথ্য বসানো হয়েছে!' },
  fixFields: { en: 'Please fix the highlighted fields.', bn: 'চিহ্নিত ঘরগুলো ঠিক করুন।' },

  note: { en: 'Order note (optional)', bn: 'অর্ডার নোট (ঐচ্ছিক)' },
  noteExample: { en: 'e.g. call before delivery', bn: 'যেমন: ডেলিভারির আগে ফোন করবেন' },
  added: { en: 'Added to order list.', bn: 'অর্ডার তালিকায় যোগ হয়েছে।' },
  detailsFilled: { en: 'Billing details auto-filled!', bn: 'আপনার তথ্য বসানো হয়েছে!' },
  needsProduct: { en: 'Please select at least one product.', bn: 'অন্তত একটি পণ্য বেছে নিন।' },
  needsDetails: {
    en: 'Please fill in your name, mobile number, address and delivery area.',
    bn: 'আপনার নাম, মোবাইল নম্বর, ঠিকানা ও ডেলিভারি এলাকা দিন।',
  },
} as const satisfies Record<string, Message>;

export const SHIPPING_ZONES = [
  {
    zone: 'outside_dhaka',
    label: { en: 'Outside Dhaka Delivery', bn: 'ঢাকার বাইরে ডেলিভারি' },
  },
  {
    zone: 'inside_dhaka',
    label: { en: 'Inside Dhaka Delivery', bn: 'ঢাকার ভেতরে ডেলিভারি' },
  },
] as const satisfies readonly { zone: string; label: Message }[];
