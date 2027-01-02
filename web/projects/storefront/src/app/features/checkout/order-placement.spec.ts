import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';

import { ApiFailure } from '../../core/api';
import { Order, PlaceOrderResult } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { OrderService, PlaceOrderInput } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { LEAVE_SHOP, OrderDraft, OrderPlacement } from './order-placement';

const FROM_BAG: OrderDraft = {
  customer: { name: 'Test Shopper', phone: '+8801712345678', email: null },
  address: { area_id: 111, address_line: 'House 4, Road 7', landmark: null },
  payment_method: 'cod',
};
const FROM_LIST: OrderDraft = { ...FROM_BAG, items: [{ variant_id: 5, qty: 1 }] };
const PAY_PAGE = '/payment/result?code=SC100004&status=unknown';
const THANKS = '/order/SC100004/success';

const saved = (method: string, payment: string): Order =>
  ({
    code: 'SC100004',
    status: 'pending',
    payment_method: method,
    payment_status: payment,
  }) as Order;
/** What the API says about an order that it has, although it refuses this request. */
const refusal = (code: string, method: string, payment: string, status = 'pending'): ApiFailure =>
  new ApiFailure(code, 'About your order SC100004.', 409, {
    order_code: 'SC100004',
    status,
    payment_method: method,
    payment_status: payment,
  });

describe('OrderPlacement', () => {
  const place = vi.fn(
    (_input: PlaceOrderInput, _key: string): Observable<PlaceOrderResult> => NEVER,
  );
  const auth = { requestOtp: vi.fn(), verifyCheckout: vi.fn() };
  const cart = { reset: vi.fn(), load: vi.fn() };
  const leave = vi.fn();
  let open: ReturnType<typeof vi.fn>;
  let placement: OrderPlacement;

  beforeEach(() => {
    vi.resetAllMocks();
    auth.requestOtp.mockReturnValue(of({ debug_code: null }));
    auth.verifyCheckout.mockReturnValue(of({ otp_token: 'proof' }));
    place.mockReturnValue(of({ order: saved('cod', 'unpaid'), payment_action: null }));
    TestBed.configureTestingModule({
      providers: [
        OrderPlacement,
        { provide: OrderService, useValue: { place } },
        { provide: AuthStore, useValue: auth },
        { provide: CartStore, useValue: cart },
        { provide: LEAVE_SHOP, useValue: leave },
      ],
    });
    open = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true) as never;
    placement = TestBed.inject(OrderPlacement);
  });

  const openedPage = (): unknown => open.mock.lastCall?.[0];
  const keys = (): string[] => place.mock.calls.map(([, key]) => key);
  const lastToast = (): string | undefined => TestBed.inject(Toasts).items().at(-1)?.text;

  describe('after the order was placed', () => {
    it('thanks for a cash order and takes its details along', async () => {
      await placement.confirm(FROM_BAG, false);
      expect(open).toHaveBeenCalledWith(THANKS, { state: { order: saved('cod', 'unpaid') } });
      expect(leave).not.toHaveBeenCalled();
    });

    it('empties the bag it came from', async () => {
      await placement.confirm(FROM_BAG, false);
      expect(cart.reset).toHaveBeenCalledOnce();
    });

    it('leaves the bag alone when its products came from a list', async () => {
      await placement.confirm(FROM_LIST, false);
      expect(cart.reset).not.toHaveBeenCalled();
    });

    it('leaves for the page of the payment service', async () => {
      const url = 'https://pay.example/checkout';
      const order = saved('bkash', 'pending');
      place.mockReturnValue(of({ order, payment_action: { type: 'redirect', url } }));
      await placement.confirm({ ...FROM_BAG, payment_method: 'bkash' }, false);
      expect(leave).toHaveBeenCalledWith(url);
      expect(open).not.toHaveBeenCalled();
      expect(cart.reset).toHaveBeenCalledOnce();
    });

    it.each([
      ['is unsafe', { type: 'redirect' as const, url: 'javascript:alert(1)' }],
      ['is missing', null],
    ])('never thanks for an unpaid order when the payment address %s', async (_, action) => {
      place.mockReturnValue(of({ order: saved('bkash', 'pending'), payment_action: action }));
      await placement.confirm({ ...FROM_BAG, payment_method: 'bkash' }, false);
      expect(leave).not.toHaveBeenCalled();
      expect(openedPage()).toBe(PAY_PAGE);
    });
  });

  describe('when an earlier try had already placed the order', () => {
    // The shopper may have switched the way to pay since then, so only the saved order counts.
    it.each([
      ['cod', 'bkash', 'pending', PAY_PAGE],
      ['cod', 'sslcommerz', 'failed', PAY_PAGE],
      ['cod', 'bkash', 'paid', THANKS],
      ['bkash', 'cod', 'unpaid', THANKS],
    ] as const)(
      'chosen now: %s, saved: %s and %s',
      async (chosen, savedMethod, payment, expectedPage) => {
        place.mockReturnValue(
          throwError(() => refusal('ORDER_ALREADY_PLACED', savedMethod, payment)),
        );
        await placement.confirm({ ...FROM_BAG, payment_method: chosen }, false);
        expect(openedPage()).toBe(expectedPage);
        expect(lastToast()).toBe('About your order SC100004.');
        expect(cart.reset).toHaveBeenCalledOnce();
      },
    );
  });

  it('goes to the payment page when the order is saved but its payment could not start', async () => {
    place.mockReturnValue(throwError(() => refusal('PROVIDER_ERROR', 'bkash', 'pending')));
    await placement.confirm({ ...FROM_BAG, payment_method: 'bkash' }, false);
    expect(openedPage()).toBe(PAY_PAGE);
    expect(cart.reset).toHaveBeenCalledOnce();
  });

  describe('when the order was cancelled meanwhile', () => {
    const cancelled = refusal('ORDER_CANCELLED', 'cod', 'unpaid', 'cancelled');

    it('says so, and the next try is a new order', async () => {
      place.mockReturnValueOnce(throwError(() => cancelled));
      await placement.confirm(FROM_LIST, false);
      expect(open).not.toHaveBeenCalled();
      expect(lastToast()).toBe('About your order SC100004.');

      await placement.confirm(FROM_LIST, false);
      expect(openedPage()).toBe(THANKS);
      expect(new Set(keys()).size).toBe(2);
    });

    it('shows what is in the bag now, because the cancelled order had emptied it', async () => {
      place.mockReturnValueOnce(throwError(() => cancelled));
      await placement.confirm(FROM_BAG, false);
      expect(cart.load).toHaveBeenCalledOnce();
      expect(cart.reset).not.toHaveBeenCalled();
    });
  });

  it.each([
    new ApiFailure('NETWORK', 'No answer', 0),
    new ApiFailure('OUT_OF_STOCK', 'Sold out', 409, { variant_ids: [5] }),
    new ApiFailure('PROVIDER_ERROR', 'Try again', 502, { order_code: 'https://evil.example' }),
  ])('stays here with the same key and the bag after $code', async (problem) => {
    place.mockReturnValueOnce(throwError(() => problem));
    await placement.confirm(FROM_BAG, false);
    expect(open).not.toHaveBeenCalled();
    expect(cart.reset).not.toHaveBeenCalled();
    expect(lastToast()).toBe(problem.message);
    expect(placement.busy()).toBe(false);

    await placement.confirm(FROM_BAG, false);
    expect(keys()[0]).toBeTruthy();
    expect(new Set(keys()).size).toBe(1);
  });

  describe('code by SMS', () => {
    it('is sent instead of the order when one is needed', async () => {
      await placement.confirm(FROM_BAG, true);
      expect(auth.requestOtp).toHaveBeenCalledWith('+8801712345678', 'checkout');
      expect(placement.otpStep()).toBe(true);
      expect(place).not.toHaveBeenCalled();
    });

    it.each([' 123456 ', '১২৩৪৫৬'])(
      '"%s" is checked, and its proof sent with the order',
      async (code) => {
        placement.otpCode.set(code);
        await placement.verifyAndPlace(FROM_BAG);
        expect(auth.verifyCheckout).toHaveBeenCalledWith('+8801712345678', '123456');
        expect(place.mock.lastCall![0].otp_token).toBe('proof');
        expect(placement.otpStep()).toBe(false);
      },
    );

    it('is not checked when it cannot be one', async () => {
      placement.otpCode.set('12');
      await placement.verifyAndPlace(FROM_BAG);
      expect(auth.verifyCheckout).not.toHaveBeenCalled();
      expect(lastToast()).toBe('Enter the code we sent by SMS.');
    });

    it('is sent when only the server knew that one was needed', async () => {
      place.mockReturnValueOnce(
        throwError(() => new ApiFailure('OTP_REQUIRED', 'Code needed', 403)),
      );
      await placement.confirm(FROM_BAG, false);
      expect(auth.requestOtp).toHaveBeenCalledOnce();
      expect(placement.otpStep()).toBe(true);
    });
  });

  describe('two quick taps', () => {
    it('send one code', async () => {
      const answer = new Subject<{ debug_code: null }>();
      auth.requestOtp.mockReturnValue(answer);
      const taps = [placement.confirm(FROM_BAG, true), placement.resendCode('+8801712345678')];
      expect(placement.busy()).toBe(true);
      answer.next({ debug_code: null });
      await Promise.all(taps);
      expect(auth.requestOtp).toHaveBeenCalledOnce();
      expect(placement.busy()).toBe(false);
    });

    it('check the code once, because the second check would find it used', async () => {
      const answer = new Subject<{ otp_token: string }>();
      auth.verifyCheckout.mockReturnValue(answer);
      placement.otpCode.set('123456');
      const taps = [placement.verifyAndPlace(FROM_BAG), placement.verifyAndPlace(FROM_BAG)];
      answer.next({ otp_token: 'proof' });
      await Promise.all(taps);
      expect(auth.verifyCheckout).toHaveBeenCalledOnce();
      expect(place).toHaveBeenCalledOnce();
    });

    it('place one order', async () => {
      const answer = new Subject<PlaceOrderResult>();
      place.mockReturnValue(answer);
      const taps = [placement.confirm(FROM_BAG, false), placement.confirm(FROM_BAG, false)];
      answer.next({ order: saved('cod', 'unpaid'), payment_action: null });
      await Promise.all(taps);
      expect(place).toHaveBeenCalledOnce();
    });
  });
});
