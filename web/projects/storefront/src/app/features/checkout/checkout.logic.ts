import { ApiFailure } from '../../core/api';
import { PaymentMethod } from '../../core/api.types';
import { BD_PHONE_PATTERN } from '../../core/format';

export interface PaymentOption {
  value: PaymentMethod;
  label: string;
  hint: string;
}

export const PAYMENT_OPTIONS: readonly PaymentOption[] = [
  { value: 'cod', label: 'Cash on delivery', hint: 'Pay the rider when your parcel arrives.' },
  { value: 'bkash', label: 'bKash', hint: 'Pay instantly from your bKash account.' },
  {
    value: 'sslcommerz',
    label: 'Card / Mobile banking',
    hint: 'Visa, Mastercard, Nagad, Rocket via SSLCommerz.',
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

/** "01712 345-678" / "+8801712345678" → "+8801712345678"; invalid → null. */
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s-]/g, '');
  if (!BD_PHONE_PATTERN.test(compact)) return null;
  return `+88${compact.slice(compact.indexOf('01'))}`;
}

/** "+8801712345678" → "01712345678" for display in inputs. */
export function localPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  return phone.startsWith('+88') ? phone.slice(3) : phone;
}

export function validateCheckout(form: CheckoutForm): CheckoutErrors {
  const errors: CheckoutErrors = {};
  const name = form.name.trim();
  if (name.length < NAME_MIN || name.length > NAME_MAX)
    errors.name = 'Please enter your full name.';
  if (!normalizePhone(form.phone)) errors.phone = 'Enter a valid mobile number, e.g. 01712345678.';
  if (form.email.trim() && !EMAIL_PATTERN.test(form.email.trim()))
    errors.email = 'Enter a valid email or leave it blank.';
  if (!form.areaId) errors.areaId = 'Choose your delivery area.';
  const address = form.addressLine.trim();
  if (address.length < ADDRESS_MIN || address.length > ADDRESS_MAX) {
    errors.addressLine = 'Enter your house, road and area details.';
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

/**
 * Where a shopper goes on whose order is already placed: an earlier try placed it, but the answer got lost.
 * An order to be paid online was not paid then, so it leads to the page that offers the payment again.
 */
export function placedOrderUrl(err: unknown, method: PaymentMethod): string | null {
  if (!(err instanceof ApiFailure) || err.code !== 'ORDER_ALREADY_PLACED') return null;
  const code = err.details['order_code'];
  if (typeof code !== 'string' || !ORDER_CODE.test(code)) return null;
  return method === 'cod' ? `/order/${code}/success` : `/payment/result?code=${code}&status=unknown`;
}

export function newIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  c?.getRandomValues?.(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') || `${Date.now()}`;
}
