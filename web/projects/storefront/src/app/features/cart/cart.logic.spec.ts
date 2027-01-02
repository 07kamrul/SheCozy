import { afterDiscount } from './cart.logic';

describe('afterDiscount', () => {
  it('takes the discount off the subtotal', () => {
    expect(afterDiscount('1500.00', '150.00')).toBe('1350.00');
  });

  it('keeps paisa exact', () => {
    expect(afterDiscount('100.30', '0.10')).toBe('100.20');
  });

  it('never goes below zero', () => {
    expect(afterDiscount('50.00', '80.00')).toBe('0.00');
  });
});
