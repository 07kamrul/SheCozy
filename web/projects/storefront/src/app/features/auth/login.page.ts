import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { Seo } from '../../core/seo';
import { SettingsStore } from '../../core/settings.store';
import { Toasts } from '../../core/toasts';
import { normalizePhone } from '../checkout/checkout.logic';
import { PasswordPanelComponent } from './password-panel';
import { safeReturnUrl } from './return-url';
import { SocialButtonsComponent } from './social-buttons';

@Component({
  selector: 'sc-login-page',
  imports: [PasswordPanelComponent, SocialButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc flex justify-center py-10">
      <div class="card w-full max-w-md p-6">
        <h1 class="text-2xl sm:text-3xl">Log in or sign up</h1>
        <div class="mt-3 flex rounded-md bg-brand-50 p-1 text-sm font-semibold" role="tablist">
          <button type="button" role="tab" class="flex-1 rounded px-3 py-1.5" [attr.aria-selected]="!usePassword()"
                  [class]="!usePassword() ? 'bg-white text-brand-600 shadow' : 'text-muted'" (click)="usePassword.set(false)">One-time code</button>
          <button type="button" role="tab" class="flex-1 rounded px-3 py-1.5" [attr.aria-selected]="usePassword()"
                  [class]="usePassword() ? 'bg-white text-brand-600 shadow' : 'text-muted'" (click)="usePassword.set(true)">Use password instead</button>
        </div>

        @if (usePassword()) {
          <sc-password-panel (signedIn)="finish()" />
        } @else if (step() === 'phone') {
          <p class="mt-4 text-sm text-muted">We'll text you a one-time code. No password needed.</p>
          <form class="mt-6 space-y-4" (submit)="$event.preventDefault(); sendCode()">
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
            <button class="btn-primary w-full py-3" [disabled]="busy()">
              {{ busy() ? 'Sending…' : 'Send code' }}
            </button>
          </form>
        } @else {
          <form class="mt-6 space-y-4" (submit)="$event.preventDefault(); verify()">
            <p class="text-sm">
              Code sent to <b>{{ phone() }}</b>
              <button
                type="button"
                class="ml-2 text-brand-600 underline"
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
            <button class="btn-primary w-full py-3" [disabled]="busy()">
              {{ busy() ? 'Verifying…' : 'Continue' }}
            </button>
            <button
              type="button"
              class="w-full text-sm font-semibold text-muted hover:text-brand-600"
              [disabled]="busy()"
              (click)="sendCode()"
            >
              Resend code
            </button>
          </form>
        }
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
