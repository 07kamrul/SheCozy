import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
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
  imports: [StoreLogoComponent, PasswordPanelComponent, SocialButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex min-h-[80vh] items-center justify-center bg-linear-to-br from-brand-100 via-brand-50 to-brand-100 px-4 py-12 sm:py-20"
    >
      <div class="card w-full max-w-[26rem] p-6 shadow-md sm:p-8">
        <sc-store-logo class="justify-center" />
        <h1 class="mt-5 text-center text-2xl">Log in or sign up</h1>

        @if (usePassword()) {
          <sc-password-panel (signedIn)="finish()" />
        } @else if (step() === 'phone') {
          <p class="mt-2 text-center text-sm text-muted">
            We'll text you a one-time code. No password needed.
          </p>
          <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); sendCode()">
            <label class="block">
              <span class="label">Mobile number</span>
              <input
                class="input"
                type="tel"
                inputmode="tel"
                autocomplete="tel"
                placeholder="01XXXXXXXXX"
                maxlength="16"
                [value]="phone()"
                (input)="phone.set($any($event.target).value)"
              />
            </label>
            <button class="btn-primary w-full" [disabled]="busy()">
              {{ busy() ? 'Sending…' : 'Send code' }}
            </button>
          </form>
        } @else {
          <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); verify()">
            <p class="text-sm">
              Code sent to <b>{{ phone() }}</b>
              <button
                type="button"
                class="ml-2 font-bold text-brand-500 underline"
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
                class="input text-center text-lg tracking-[0.5em]"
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
            <button class="btn-primary w-full" [disabled]="busy()">
              {{ busy() ? 'Verifying…' : 'Continue' }}
            </button>
            <button
              type="button"
              class="w-full text-sm font-bold text-muted hover:text-brand-600"
              [disabled]="busy()"
              (click)="sendCode()"
            >
              Resend code
            </button>
          </form>
        }
        <button
          type="button"
          class="btn-outline mt-6 w-full"
          (click)="usePassword.set(!usePassword())"
        >
          {{ usePassword() ? 'Use a one-time SMS code instead' : 'Use password instead' }}
        </button>
        <sc-social-buttons (signedIn)="finish()" />
        <p class="mt-6 text-center text-xs text-muted">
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

  readonly returnUrl = input<string | undefined>();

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
