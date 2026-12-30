import { PaymentMethod } from './api.types';
import { MessageKey } from './i18n/en';

/** Every way to pay that the checkout offers. */
export const PAYMENT_METHODS: readonly { value: PaymentMethod; label: MessageKey }[] = [
  { value: 'cod', label: 'pay.cod' },
  { value: 'bkash', label: 'pay.bkash' },
  { value: 'sslcommerz', label: 'pay.sslcommerz' },
];
