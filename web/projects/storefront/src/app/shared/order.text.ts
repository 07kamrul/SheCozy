import { Names } from '../core/format';
import { Message } from '../core/i18n/message';

/** What several pages say about an order. */
export const ORDER_TEXT = {
  title: { en: 'Order {code}', bn: 'অর্ডার {code}' },
  placed: { en: 'Placed {date}', bn: 'অর্ডারের তারিখ: {date}' },
  details: { en: 'Order details', bn: 'অর্ডারের বিস্তারিত' },
  timeline: { en: 'Delivery timeline', bn: 'অর্ডারের অগ্রগতি' },
  tracking: { en: 'Tracking:', bn: 'ট্র্যাকিং নম্বর:' },
} as const satisfies Record<string, Message>;

export const PAYMENT_STATUS: Names = {
  unpaid: { en: 'Unpaid', bn: 'পরিশোধ হয়নি' },
  pending: { en: 'Pending', bn: 'পেমেন্ট অপেক্ষমাণ' },
  paid: { en: 'Paid', bn: 'পরিশোধিত' },
  partially_paid: { en: 'Partially paid', bn: 'আংশিক পরিশোধিত' },
  failed: { en: 'Failed', bn: 'পেমেন্ট ব্যর্থ' },
  refunded: { en: 'Refunded', bn: 'টাকা ফেরত দেওয়া হয়েছে' },
  partially_refunded: { en: 'Partially refunded', bn: 'আংশিক টাকা ফেরত দেওয়া হয়েছে' },
};

export const SHIPMENT_STATUS: Names = {
  booked: { en: 'Booked', bn: 'কুরিয়ারে বুক করা হয়েছে' },
  in_transit: { en: 'In transit', bn: 'পথে আছে' },
  delivered: { en: 'Delivered', bn: 'ডেলিভারি সম্পন্ন' },
  partial_delivered: { en: 'Partially delivered', bn: 'আংশিক ডেলিভারি হয়েছে' },
  returned: { en: 'Returned', bn: 'ফেরত এসেছে' },
  cancelled: { en: 'Cancelled', bn: 'বাতিল' },
};

export const COURIERS: Names = {
  steadfast: { en: 'Steadfast', bn: 'স্টেডফাস্ট' },
  pathao: { en: 'Pathao', bn: 'পাঠাও' },
  // One that staff book by hand.
  manual: { en: 'Courier', bn: 'কুরিয়ার' },
};
