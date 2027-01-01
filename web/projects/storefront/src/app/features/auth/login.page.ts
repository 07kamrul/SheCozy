import { ChangeDetectionStrategy, Component, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { SettingsStore } from '../../core/settings.store';
import { Toasts } from '../../core/toasts';
import { StoreLogoComponent } from '../../layout/store-logo';
import { normalizePhone } from '../checkout/checkout.logic';
import { PasswordPanelComponent } from './password-panel';
import { safeReturnUrl } from './return-url';
import { SocialButtonsComponent } from './social-buttons';

@Component({
  selector: 'sc-login-page',
  imports: [RouterLink, StoreLogoComponent, PasswordPanelComponent, SocialButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex min-h-[82vh] items-center justify-center bg-linear-to-b from-brand-100/75 via-cream to-cream px-4 py-12 sm:py-16"
    >
      <div
        class="w-full max-w-[28rem] rounded-3xl border border-line/65 bg-white p-7 shadow-lg sm:p-9"
      >
        <sc-store-logo class="justify-center" />
        <h1 class="mt-5 text-center font-serif text-2xl font-semibold text-plum">
          {{
            isRegister()
              ? i18n.locale() === 'bn'
                ? 'নতুন অ্যাকাউন্ট তৈরি করুন'
                : 'Create your account'
              : i18n.locale() === 'bn'
                ? 'আপনার অ্যাকাউন্টে লগইন করুন'
                : 'Welcome back'
          }}
        </h1>

        <div class="mt-5 grid grid-cols-2 rounded-full border border-line/60 bg-brand-50 p-1 text-xs font-semibold">
          <a
            routerLink="/users/login"
            class="rounded-full py-2 text-center transition"
            [class]="
              !isRegister()
                ? 'bg-brand-500 text-white shadow-sm'
                : 'text-muted hover:text-brand-500'
            "
          >
            {{ i18n.locale() === 'bn' ? 'লগইন' : 'Login' }}
          </a>
          <a
            routerLink="/users/registration"
            class="rounded-full py-2 text-center transition"
            [class]="
              isRegister()
                ? 'bg-brand-500 text-white shadow-sm'
                : 'text-muted hover:text-brand-500'
            "
          >
            {{ i18n.locale() === 'bn' ? 'সাইন আপ' : 'Sign Up' }}
          </a>
        </div>

        @if (usePassword()) {
          <sc-password-panel (signedIn)="finish()" />
        } @else if (step() === 'phone') {
          <p class="mt-4 text-center text-xs leading-relaxed text-muted">
            {{
              isRegister()
                ? i18n.locale() === 'bn'
                  ? 'আপনার মোবাইল নাম্বার বা ইমেইল দিয়ে অ্যাকাউন্ট তৈরি করুন।'
                  : 'Sign up with your Bangladesh mobile number or email.'
                : i18n.locale() === 'bn'
                  ? 'ওয়ান-টাইম কোড পেতে আপনার মোবাইল নাম্বার লিখুন।'
                  : 'Enter your Bangladesh mobile number to receive a one-time code.'
            }}
          </p>
          <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); sendCode()">
            @if (isRegister()) {
              <label class="block">
                <span class="label">{{ i18n.locale() === 'bn' ? 'পূর্ণ নাম' : 'Full Name' }}</span>
                <input
                  class="input"
                  autocomplete="name"
                  [placeholder]="i18n.locale() === 'bn' ? 'আপনার নাম' : 'Full Name'"
                  maxlength="80"
                  [value]="fullName()"
                  (input)="fullName.set($any($event.target).value)"
                />
              </label>
            }
            <label class="block">
              <span class="label">{{
                i18n.locale() === 'bn' ? 'মোবাইল নাম্বার' : 'Mobile number'
              }}</span>
              <div class="flex">
                <span
                  class="inline-flex items-center rounded-l-xl border border-r-0 border-line bg-brand-50 px-3.5 text-sm font-semibold text-plum"
                  >+88</span
                >
                <input
                  class="input rounded-l-none"
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel"
                  placeholder="01XXXXXXXXX"
                  maxlength="16"
                  [value]="phone()"
                  (input)="phone.set($any($event.target).value)"
                />
              </div>
            </label>
            <button class="btn-primary h-12 w-full" [disabled]="busy()">
              {{
                busy()
                  ? i18n.locale() === 'bn'
                    ? 'পাঠানো হচ্ছে…'
                    : 'Sending…'
                  : isRegister()
                    ? i18n.locale() === 'bn'
                      ? 'অ্যাকাউন্ট তৈরি করুন'
                      : 'Create Account'
                    : i18n.locale() === 'bn'
                      ? 'কোড পাঠান'
                      : 'Send code'
              }}
            </button>
          </form>
        } @else {
          <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); verify()">
            <p class="text-sm text-plum">
              Code sent to <b>{{ phone() }}</b>
              <button
                type="button"
                class="ml-2 font-semibold text-brand-500 underline underline-offset-4"
                (click)="step.set('phone')"
              >
                Change
              </button>
            </p>
            @if (debugCode()) {
              <p class="text-xs text-muted">Dev code: {{ debugCode() }}</p>
            }
            <label class="block">
              <span class="label">Verification code</span>
              <input
                class="input text-center font-mono text-lg tracking-[0.5em]"
                inputmode="numeric"
                autocomplete="one-time-code"
                maxlength="8"
                [value]="code()"
                (input)="code.set($any($event.target).value)"
              />
            </label>
            <label class="block">
              <span class="label">Your name (for new accounts)</span>
              <input
                class="input"
                autocomplete="name"
                maxlength="80"
                [value]="fullName()"
                (input)="fullName.set($any($event.target).value)"
              />
            </label>
            <button class="btn-primary h-12 w-full" [disabled]="busy()">
              {{ busy() ? 'Verifying…' : 'Continue' }}
            </button>
            <button
              type="button"
              class="w-full text-sm font-semibold text-muted transition hover:text-brand-500"
              [disabled]="busy()"
              (click)="sendCode()"
            >
              Resend code
            </button>
          </form>
        }
        <button
          type="button"
          class="mt-5 w-full text-center text-xs font-semibold text-brand-500 underline underline-offset-4"
          (click)="usePassword.set(!usePassword())"
        >
          {{
            usePassword()
              ? i18n.locale() === 'bn'
                ? 'ফোন ওটিপি ব্যবহার করুন'
                : 'Use Phone OTP Instead'
              : isRegister()
                ? i18n.locale() === 'bn'
                  ? 'ইমেইল / পাসওয়ার্ড দিয়ে সাইন আপ করুন'
                  : 'Or Use Email / Password for Sign Up'
                : i18n.locale() === 'bn'
                  ? 'ইমেইল / পাসওয়ার্ড দিয়ে লগইন করুন'
                  : 'Or Use Email / Password to Login'
          }}
        </button>
        <sc-social-buttons (signedIn)="finish()" />
        <p class="mt-6 text-center text-xs leading-relaxed text-muted">
          By continuing you agree to our terms and privacy policy. Your number is never shared.
        </p>
      </div>
    </div>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthStore);
  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly brand = inject(SettingsStore).brand;
  protected readonly i18n = inject(I18nStore);

  readonly returnUrl = input<string | undefined>();
  readonly mode = input<'login' | 'register'>('login');

  protected readonly isRegister = linkedSignal(() => this.mode() === 'register');
  protected readonly usePassword = signal(false);
  protected readonly step = signal<'phone' | 'code'>('phone');
  protected readonly phone = signal('');
  protected readonly code = signal('');
  protected readonly fullName = signal('');
  protected readonly debugCode = signal<string | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    inject(Seo).set('Log in');
    if (this.auth.isLoggedIn()) void this.router.navigateByUrl('/account');
  }

  protected async sendCode(): Promise<void> {
    const phone = normalizePhone(this.phone());
    if (!phone) {
      this.toasts.error('Enter a valid Bangladeshi mobile number (01XXXXXXXXX).');
      return;
    }
    await this.run(async () => {
      const res = await firstValueFrom(this.auth.requestOtp(phone, 'login'));
      this.debugCode.set(res.debug_code);
      this.step.set('code');
    });
  }

  protected async verify(): Promise<void> {
    const phone = normalizePhone(this.phone());
    const code = this.code().trim();
    if (!phone || !/^\d{4,8}$/.test(code)) {
      this.toasts.error('Enter the code we sent by SMS.');
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.auth.verifyLogin(phone, code, this.fullName().trim() || undefined));
      await this.finish();
    });
  }

  /** Shared by every sign-in method once the AuthStore holds the tokens. */
  protected async finish(): Promise<void> {
    await this.cart.mergeIntoAccount();
    this.toasts.success(`Welcome to ${this.brand().name_en}!`);
    await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
