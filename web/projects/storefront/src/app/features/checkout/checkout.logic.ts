import { ApiFailure } from '../../core/api';
import { Order, PaymentMethod } from '../../core/api.types';
import { BD_PHONE_PATTERN } from '../../core/format';
import { normalizeDigits } from '../../core/i18n/message';

export interface PaymentOption {
  value: PaymentMethod;
  label: string;
  labelBn: string;
  hint: string;
  hintBn: string;
}

export const PAYMENT_OPTIONS: readonly PaymentOption[] = [
  {
    value: 'cod',
    label: 'Cash on delivery',
    labelBn: 'ক্যাশ অন ডেলিভারি',
    hint: 'Pay the rider when your parcel arrives.',
    hintBn: 'পার্সেল হাতে পেয়ে ডেলিভারি ম্যানকে টাকা দিন।',
  },
  {
    value: 'bkash',
    label: 'bKash',
    labelBn: 'বিকাশ',
    hint: 'Pay instantly from your bKash account.',
    hintBn: 'আপনার বিকাশ অ্যাকাউন্ট থেকে সঙ্গে সঙ্গে পেমেন্ট করুন।',
  },
  {
    value: 'sslcommerz',
    label: 'Card / Mobile banking',
    labelBn: 'কার্ড / মোবাইল ব্যাংকিং',
    hint: 'Visa, Mastercard, Nagad, Rocket via SSLCommerz.',
    hintBn: 'SSLCommerz দিয়ে ভিসা, মাস্টারকার্ড, নগদ, রকেট।',
  },
];

export interface CheckoutForm {
  name: string;
  phone: string;
  email: string;
  areaId: number | null;
  addressLine: string;
}

export type CheckoutErrors = Partial<Record<keyof CheckoutForm, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_MIN = 2;
const NAME_MAX = 80;
const ADDRESS_MIN = 5;
const ADDRESS_MAX = 255;

/** "01712 345-678" / "+8801712345678" / "০১৭১২৩৪৫৬৭৮" → "+8801712345678"; invalid → null. */
export function normalizePhone(raw: string): string | null {
  const compact = normalizeDigits(raw).replace(/[\s-]/g, '');
  if (!BD_PHONE_PATTERN.test(compact)) return null;
  return `+88${compact.slice(compact.indexOf('01'))}`;
}

/** The code of an SMS or an order as the API knows it, whichever keyboard it was typed on. */
export function normalizeCode(raw: string): string {
  return normalizeDigits(raw).trim();
}

/** "+8801712345678" → "01712345678" for display in inputs. */
export function localPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  return phone.startsWith('+88') ? phone.slice(3) : phone;
}

/** Picks the wording of the shopper's language; see I18nStore.pick. */
type Wording = (en: string, bn: string) => string;

export function validateCheckout(form: CheckoutForm, say: Wording): CheckoutErrors {
  const errors: CheckoutErrors = {};
  const name = form.name.trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    errors.name = say('Please enter your full name.', 'আপনার পুরো নাম লিখুন।');
  }
  if (!normalizePhone(form.phone)) {
    errors.phone = say(
      'Enter a valid mobile number, e.g. 01712345678.',
      'সঠিক মোবাইল নম্বর দিন, যেমন 01712345678।',
    );
  }
  if (form.email.trim() && !EMAIL_PATTERN.test(form.email.trim())) {
    errors.email = say('Enter a valid email or leave it blank.', 'সঠিক ইমেইল দিন অথবা খালি রাখুন।');
  }
  if (!form.areaId) {
    errors.areaId = say('Choose your delivery area.', 'আপনার ডেলিভারি এলাকা বেছে নিন।');
  }
  const address = form.addressLine.trim();
  if (address.length < ADDRESS_MIN || address.length > ADDRESS_MAX) {
    errors.addressLine = say(
      'Enter your house, road and area details.',
      'বাসা, রোড ও এলাকার বিবরণ লিখুন।',
    );
  }
  return errors;
}

/** Only follow gateway redirects over https (http allowed for local sandbox fakes). */
export function isSafePaymentUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && parsed.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

const ORDER_CODE = /^SC\d+$/;

export type PlacedOrder = Pick<Order, 'code' | 'status' | 'payment_status'> & {
  payment_method: string;
};

/**
 * The order that the server has although it refused or failed this request. For example, an earlier try placed
 * it and the answer got lost, or the payment service is down. Null when nothing was ordered.
 */
export function placedOrderIn(refusal: ApiFailure): PlacedOrder | null {
  const { order_code: code, status, payment_method, payment_status } = refusal.details;
  if (typeof code !== 'string' || !ORDER_CODE.test(code)) return null;
  return {
    code,
    status: String(status),
    payment_method: String(payment_method),
    payment_status: String(payment_status),
  };
}

/**
 * The page that follows a placed order. How the saved order is paid decides, not what is chosen on the page now:
 * an order that still has to be paid online leads to the page for that, or it would expire unnoticed.
 */
export function placedOrderPage(order: PlacedOrder): string {
  const isSettled = order.payment_method === 'cod' || order.payment_status === 'paid';
  return isSettled
    ? `/order/${order.code}/success`
    : `/payment/result?code=${order.code}&status=unknown`;
}

export function newIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  c?.getRandomValues?.(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') || `${Date.now()}`;
}
