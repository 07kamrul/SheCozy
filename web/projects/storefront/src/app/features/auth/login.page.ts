import { ChangeDetectionStrategy, Component, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { Seo } from '../../core/seo';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { StoreLogoComponent } from '../../layout/store-logo';
import { normalizeCode, normalizePhone } from '../checkout/checkout.logic';
import { WRONG_PHONE } from './auth-rules';
import { AUTH_TEXT } from './auth.text';
import { PasswordPanelComponent } from './password-panel';
import { safeReturnUrl } from './return-url';
import { SocialButtonsComponent } from './social-buttons';

@Component({
  selector: 'sc-login-page',
  imports: [RouterLink, StoreLogoComponent, PasswordPanelComponent, SocialButtonsComponent, TPipe],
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
          {{ (isRegister() ? text.createTitle : text.welcomeBack) | t }}
        </h1>

        <div class="mt-5 grid grid-cols-2 rounded-full border border-line/60 bg-brand-50 p-1 text-xs font-semibold">
          <a
            routerLink="/users/login"
            class="rounded-full py-2 text-center transition pointer-coarse:py-3.5"
            [class]="
              !isRegister()
                ? 'bg-brand-500 text-white shadow-sm'
                : 'text-muted hover:text-brand-500'
            "
          >
            {{ text.signInTab | t }}
          </a>
          <a
            routerLink="/users/registration"
            class="rounded-full py-2 text-center transition pointer-coarse:py-3.5"
            [class]="
              isRegister()
                ? 'bg-brand-500 text-white shadow-sm'
                : 'text-muted hover:text-brand-500'
            "
          >
            {{ text.signUpTab | t }}
          </a>
        </div>

        @if (usePassword()) {
          <sc-password-panel (signedIn)="finish()" />
        } @else if (step() === 'phone') {
          <p class="mt-4 text-center text-xs leading-relaxed text-muted">
            {{ (isRegister() ? text.signUpIntro : text.signInIntro) | t }}
          </p>
          <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); sendCode()">
            @if (isRegister()) {
              <label class="block">
                <span class="label">{{ text.fullName | t }}</span>
                <input
                  class="input"
                  autocomplete="name"
                  maxlength="80"
                  [value]="fullName()"
                  (input)="fullName.set($any($event.target).value)"
                />
              </label>
            }
            <label class="block">
              <span class="label">{{ 'contact.phone' | t }}</span>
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
                (busy() ? text.sending : isRegister() ? text.createAccount : text.sendCode) | t
              }}
            </button>
          </form>
        } @else {
          <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); verify()">
            <p class="text-sm text-plum">
              {{ text.codeSentTo | t }} <b>{{ phone() }}</b>
              <button
                type="button"
                class="ml-2 font-semibold text-brand-500 underline underline-offset-4"
                (click)="step.set('phone')"
              >
                {{ text.change | t }}
              </button>
            </p>
            @if (debugCode()) {
              <p class="text-xs text-muted">{{ 'otp.devCode' | t: { code: debugCode()! } }}</p>
            }
            <label class="block">
              <span class="label">{{ 'otp.code' | t }}</span>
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
              <span class="label">{{ text.nameIfNew | t }}</span>
              <input
                class="input"
                autocomplete="name"
                maxlength="80"
                [value]="fullName()"
                (input)="fullName.set($any($event.target).value)"
              />
            </label>
            <button class="btn-primary h-12 w-full" [disabled]="busy()">
              {{ (busy() ? text.verifying : text.continue) | t }}
            </button>
            <button
              type="button"
              class="w-full text-sm font-semibold text-muted transition hover:text-brand-500"
              [disabled]="busy()"
              (click)="sendCode()"
            >
              {{ 'otp.resend' | t }}
            </button>
          </form>
        }
        <button
          type="button"
          class="mt-3 min-h-11 w-full text-center text-xs font-semibold text-brand-500 underline underline-offset-4"
          (click)="usePassword.set(!usePassword())"
        >
          {{
            (usePassword()
              ? text.useCode
              : isRegister()
                ? text.usePasswordToSignUp
                : text.usePasswordToSignIn
            ) | t
          }}
        </button>
        <sc-social-buttons (signedIn)="finish()" />
        <p class="mt-6 text-center text-xs leading-relaxed text-muted">
          {{ text.terms | t }}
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
  protected readonly text = AUTH_TEXT;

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
    inject(Seo).set(AUTH_TEXT.pageTitle);
    if (this.auth.isLoggedIn()) void this.router.navigateByUrl('/account');
  }

  protected async sendCode(): Promise<void> {
    const phone = normalizePhone(this.phone());
    if (!phone) {
      this.toasts.error(WRONG_PHONE);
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
    const code = normalizeCode(this.code());
    if (!phone || !/^\d{4,8}$/.test(code)) {
      this.toasts.error(AUTH_TEXT.needsCode);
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
    this.toasts.success(AUTH_TEXT.welcome);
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
