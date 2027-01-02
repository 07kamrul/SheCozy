import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ApiFailure } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { I18nStore } from '../../core/i18n.store';
import { OrderService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { wordsOf } from '../../testing/words-of';
import { PaymentResultPage } from './payment-result.page';

const PHONE = '+8801712345678';

describe('PaymentResultPage', () => {
  const orders = { switchToCod: vi.fn(), retryPayment: vi.fn() };
  const auth = { requestOtp: vi.fn(), verifyCheckout: vi.fn() };
  let fixture: ComponentFixture<PaymentResultPage>;
  let open: ReturnType<typeof vi.fn>;

  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const type = (selector: string, value: string): void => {
    const field = page().querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  const press = async (text: string): Promise<void> => {
    const buttons = [...page().querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim() === text)!.click();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    orders.switchToCod.mockReturnValue(of({}));
    auth.requestOtp.mockReturnValue(of({ expires_in: 300, debug_code: null }));
    auth.verifyCheckout.mockReturnValue(of({ otp_token: 'proof' }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OrderService, useValue: orders },
        { provide: AuthStore, useValue: auth },
      ],
    });
    open = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
    fixture = TestBed.createComponent(PaymentResultPage);
    fixture.componentRef.setInput('code', 'SC100004');
    await fixture.whenStable();
    type('input[type=tel]', '01712345678');
  });

  it('changes a small order to cash at once', async () => {
    await press('Pay on delivery');

    expect(orders.switchToCod).toHaveBeenCalledExactlyOnceWith('SC100004', PHONE, null);
    expect(open).toHaveBeenCalledWith(['/order', 'SC100004', 'success']);
    expect(page().querySelector('sc-otp-box')).toBeNull();
  });

  it('tells a shopper in Bangla that the order is safe and how to pay for it', async () => {
    TestBed.inject(I18nStore).set('bn');
    fixture.componentRef.setInput('status', 'unknown');
    await fixture.whenStable();

    expect(wordsOf(page().querySelector('h1'))).toBe('আপনার পেমেন্ট নিশ্চিত করা যায়নি');
    expect(wordsOf(page().querySelector('h1 + p'))).toBe(
      'আপনার অর্ডার SC100004 সেভ করা আছে। আবার পেমেন্ট করতে পারেন, অথবা ক্যাশ অন ডেলিভারি বেছে নিতে পারেন।',
    );
    await press('ক্যাশ অন ডেলিভারি বেছে নিন');
    expect(orders.switchToCod).toHaveBeenCalledExactlyOnceWith('SC100004', PHONE, null);
    expect(TestBed.inject(Toasts).items().at(-1)?.text).toBe('ক্যাশ অন ডেলিভারি করা হয়েছে।');
  });

  it('asks for the code by SMS when the server wants the phone verified', async () => {
    const refused = new ApiFailure('OTP_REQUIRED', 'Please verify your phone number', 403);
    orders.switchToCod.mockReturnValueOnce(throwError(() => refused));
    await press('Pay on delivery');

    expect(auth.requestOtp).toHaveBeenCalledExactlyOnceWith(PHONE, 'checkout');
    expect(open).not.toHaveBeenCalled();

    type('sc-otp-box input', '১২৩৪৫৬');
    await press('Verify');

    expect(auth.verifyCheckout).toHaveBeenCalledWith(PHONE, '123456');
    expect(orders.switchToCod).toHaveBeenLastCalledWith('SC100004', PHONE, 'proof');
    expect(open).toHaveBeenCalledWith(['/order', 'SC100004', 'success']);
  });
});
