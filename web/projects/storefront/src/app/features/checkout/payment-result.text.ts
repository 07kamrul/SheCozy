import { Message } from '../../core/i18n/message';

export const PAYMENT_RESULT_TEXT = {
  pageTitle: { en: 'Payment status', bn: 'পেমেন্টের অবস্থা' },
  unknown: { en: "We couldn't confirm your payment", bn: 'আপনার পেমেন্ট নিশ্চিত করা যায়নি' },
  failed: { en: 'Payment was not completed', bn: 'পেমেন্ট সম্পূর্ণ হয়নি' },
  /** Followed by the order number in bold, then by `isSaved`. */
  yourOrder: { en: 'Your order', bn: 'আপনার অর্ডার' },
  isSaved: {
    en: 'is saved. You can try paying again or switch to cash on delivery.',
    bn: 'সেভ করা আছে। আবার পেমেন্ট করতে পারেন, অথবা ক্যাশ অন ডেলিভারি বেছে নিতে পারেন।',
  },
  notCharged: {
    en: 'No money was taken. If you were charged, please contact us with your bKash/transaction ID.',
    bn: 'কোনো টাকা কাটা হয়নি। টাকা কাটা হয়ে থাকলে বিকাশ বা ট্রানজ্যাকশন আইডিসহ আমাদের সঙ্গে যোগাযোগ করুন।',
  },
  phone: { en: 'Mobile number used for the order', bn: 'অর্ডারে দেওয়া মোবাইল নম্বর' },
  retry: { en: 'Try payment again', bn: 'আবার পেমেন্ট করুন' },
  cash: { en: 'Pay on delivery', bn: 'ক্যাশ অন ডেলিভারি বেছে নিন' },
  contact: { en: 'Contact support', bn: 'আমাদের সঙ্গে যোগাযোগ করুন' },
  needsPhone: {
    en: 'Enter the mobile number you used for this order.',
    bn: 'এই অর্ডারে যে মোবাইল নম্বর দিয়েছিলেন, সেটি লিখুন।',
  },
  switched: { en: 'Switched to cash on delivery.', bn: 'ক্যাশ অন ডেলিভারি করা হয়েছে।' },
} as const satisfies Record<string, Message>;
