import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { I18nStore } from '../../core/i18n.store';
import { wordsOf } from '../../testing/words-of';
import { LoginPage } from './login.page';

describe('LoginPage', () => {
  const auth = {
    isLoggedIn: signal(false),
    requestOtp: vi.fn(() => of({ expires_in: 300, debug_code: null })),
    verifyLogin: vi.fn(() => of({})),
  };
  let fixture: ComponentFixture<LoginPage>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: auth },
        { provide: CartStore, useValue: { mergeIntoAccount: () => Promise.resolve() } },
      ],
    });
    fixture = TestBed.createComponent(LoginPage);
    await fixture.whenStable();
  });

  it('signs in with a number and a code in Bangla digits', async () => {
    const open = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fill = async (selector: string, value: string): Promise<void> => {
      const field = root().querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      root()
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { cancelable: true }));
      await fixture.whenStable();
    };

    await fill('input[type=tel]', '০১৭১২৩৪৫৬৭৮');
    expect(auth.requestOtp).toHaveBeenCalledWith('+8801712345678', 'login');
    await fill('input[autocomplete=one-time-code]', '১২৩৪৫৬');

    expect(auth.verifyLogin).toHaveBeenCalledWith('+8801712345678', '123456', undefined);
    expect(open).toHaveBeenCalledWith('/account');
  });

  // The courier and the SMS company get the number, so the page must not promise that nobody does.
  it.each([
    ['en', 'We use your number only to sign you in and for your orders.'],
    ['bn', 'আপনার নম্বর শুধু সাইন ইন ও অর্ডারের কাজে ব্যবহার করা হয়।'],
  ] as const)('says what the number is used for (%s)', async (language, use) => {
    TestBed.inject(I18nStore).set(language);
    await fixture.whenStable();

    expect(wordsOf(root())).toContain(use);
  });
});
