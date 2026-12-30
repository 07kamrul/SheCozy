import { PAYMENT_OPTIONS } from '../features/checkout/checkout.logic';
import { PAYMENT_METHODS } from './payment-methods';

describe('PAYMENT_METHODS', () => {
  it('names exactly the ways to pay that the checkout offers', () => {
    expect(PAYMENT_METHODS.map((method) => method.value)).toEqual(
      PAYMENT_OPTIONS.map((option) => option.value),
    );
  });
});
