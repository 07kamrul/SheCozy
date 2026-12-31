import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { PAYMENT_OPTIONS } from '../features/checkout/checkout.logic';
import { PaymentMethod } from './api.types';
import { PAYMENT_METHODS, PaymentMethodStore } from './payment-methods';
import { OrderService } from './services';

describe('PAYMENT_METHODS', () => {
  it('names exactly the ways to pay that the checkout can offer', () => {
    expect(PAYMENT_METHODS.map((method) => method.value)).toEqual(
      PAYMENT_OPTIONS.map((option) => option.value),
    );
  });
});

describe('PaymentMethodStore', () => {
  const paymentMethods = vi.fn((): Observable<PaymentMethod[]> => of([]));
  let store: PaymentMethodStore;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [{ provide: OrderService, useValue: { paymentMethods } }],
    });
  });

  async function open(): Promise<void> {
    store = TestBed.inject(PaymentMethodStore);
    await TestBed.tick();
    await vi.waitFor(() => expect(paymentMethods).toHaveBeenCalled());
  }

  it('has what the shop can take now', async () => {
    paymentMethods.mockReturnValue(of(['cod', 'bkash']));
    await open();
    await vi.waitFor(() => expect(store.available()).toEqual(['cod', 'bkash']));
  });

  it('has only cash on delivery until a failed answer came with another try', async () => {
    paymentMethods.mockReturnValueOnce(throwError(() => new Error('offline')));
    await open();
    expect(store.available()).toEqual(['cod']);

    paymentMethods.mockReturnValue(of(['cod', 'sslcommerz']));
    await vi.waitFor(() => {
      store.retryIfFailed();
      TestBed.tick();
      expect(store.available()).toEqual(['cod', 'sslcommerz']);
    });
  });
});
