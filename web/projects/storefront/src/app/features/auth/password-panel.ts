import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { normalizeCode, normalizePhone } from '../checkout/checkout.logic';
import {
  WRONG_PHONE,
  codeProblem,
  isEmail,
  loginProblem,
  registerProblem,
  resetProblem,
} from './auth-rules';
import { AUTH_TEXT } from './auth.text';

type Mode = 'login' | 'register' | 'register-code' | 'forgot' | 'reset';

/** Password sign-in, registration and the SMS-code password reset (there is no "forgot" endpoint). */
@Component({
  selector: 'sc-password-panel',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); submit()">
      @switch (mode()) {
        @case ('login') {
          <label class="block">
            <span class="label">{{ text.identifier | t }}</span>
            <input
              class="input"
              autocomplete="username"
              [value]="identifier()"
              (input)="identifier.set($any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">{{ text.password | t }}</span>
            <input
              class="input"
              type="password"
              autocomplete="current-password"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
            />
          </label>
          <button class="btn-primary w-full" [disabled]="busy()">
            {{ (busy() ? text.signingIn : text.signIn) | t }}
          </button>
          <div class="flex justify-between text-sm">
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
              (click)="mode.set('forgot')"
            >
              {{ text.forgot | t }}
            </button>
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
              (click)="mode.set('register')"
            >
              {{ text.createAccount | t }}
            </button>
          </div>
        }
        @case ('register') {
          <label class="block"
            ><span class="label">{{ text.fullName | t }}</span>
            <input
              class="input"
              autocomplete="name"
              maxlength="120"
              [value]="fullName()"
              (input)="fullName.set($any($event.target).value)"
          /></label>
          <label class="block"
            ><span class="label">{{ 'contact.phone' | t }}</span>
            <input
              class="input"
              type="tel"
              autocomplete="tel"
              placeholder="01XXXXXXXXX"
              maxlength="16"
              [value]="phone()"
              (input)="phone.set($any($event.target).value)"
          /></label>
          <label class="block"
            ><span class="label">{{ 'contact.emailOptional' | t }}</span>
            <input
              class="input"
              type="email"
              autocomplete="email"
              [value]="email()"
              (input)="email.set($any($event.target).value)"
          /></label>
          <label class="block"
            ><span class="label">{{ text.choosePassword | t }}</span>
            <input
              class="input"
              type="password"
              autocomplete="new-password"
              maxlength="128"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
          /></label>
          <button class="btn-primary w-full" [disabled]="busy()">
            {{ (busy() ? text.sendingCode : text.createAccount) | t }}
          </button>
          <button
            type="button"
            class="w-full text-sm min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
            (click)="mode.set('login')"
          >
            {{ text.haveAccount | t }}
          </button>
        }
        @case ('register-code') {
          <p class="text-sm">
            {{ text.codeSentTo | t }} <b>{{ phone() }}</b>
          </p>
          <label class="block"
            ><span class="label">{{ text.code | t }}</span>
            <input
              #registerCode
              class="input text-center text-lg tracking-[0.5em]"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              [value]="code()"
              (input)="code.set($any($event.target).value)"
          /></label>
          <button class="btn-primary w-full" [disabled]="busy()">
            {{ (busy() ? text.creating : text.createAccount) | t }}
          </button>
          <div class="flex justify-between text-sm">
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
              (click)="mode.set('register')"
            >
              {{ text.changeDetails | t }}
            </button>
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
              [disabled]="busy()"
              (click)="sendRegisterCode()"
            >
              {{ 'otp.resend' | t }}
            </button>
          </div>
        }
        @case ('forgot') {
          <p class="text-sm text-muted">
            {{ text.forgotIntro | t }}
          </p>
          <label class="block"
            ><span class="label">{{ 'contact.phone' | t }}</span>
            <input
              class="input"
              type="tel"
              autocomplete="tel"
              placeholder="01XXXXXXXXX"
              maxlength="16"
              [value]="phone()"
              (input)="phone.set($any($event.target).value)"
          /></label>
          <button class="btn-primary w-full" [disabled]="busy()">
            {{ (busy() ? text.sending : text.sendCode) | t }}
          </button>
          <button
            type="button"
            class="w-full text-sm min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
            (click)="mode.set('login')"
          >
            {{ text.backToSignIn | t }}
          </button>
        }
        @case ('reset') {
          <p class="text-sm">
            {{ text.codeSentTo | t }} <b>{{ phone() }}</b>
          </p>
          <label class="block"
            ><span class="label">{{ text.code | t }}</span>
            <input
              class="input text-center text-lg tracking-[0.5em]"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              [value]="code()"
              (input)="code.set($any($event.target).value)"
          /></label>
          <label class="block"
            ><span class="label">{{ text.chooseNewPassword | t }}</span>
            <input
              class="input"
              type="password"
              autocomplete="new-password"
              maxlength="128"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
          /></label>
          <button class="btn-primary w-full" [disabled]="busy()">
            {{ (busy() ? text.saving : text.setPassword) | t }}
          </button>
        }
      }
    </form>
  `,
})
export class PasswordPanelComponent {
  private readonly auth = inject(AuthStore);
  private readonly toasts = inject(Toasts);
  protected readonly text = AUTH_TEXT;

  /** Emitted after the shopper is signed in. */
  readonly signedIn = output<void>();

  protected readonly mode = signal<Mode>('login');
  protected readonly busy = signal(false);
  protected readonly identifier = signal('');
  protected readonly password = signal('');
  protected readonly fullName = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly code = signal('');
  /** Number that was last texted a registration code. */
  private codeSentTo: string | null = null;
  private readonly registerCode = viewChild<ElementRef<HTMLInputElement>>('registerCode');

  constructor() {
    // This step is shorter than the form before it, so a scrolled-down page would leave its field out of view.
    effect(() => this.registerCode()?.nativeElement.focus());
  }

  protected async submit(): Promise<void> {
    switch (this.mode()) {
      case 'login':
        return this.login();
      case 'register':
        return this.continueRegistration();
      case 'register-code':
        return this.register();
      case 'forgot':
        return this.requestReset();
      case 'reset':
        return this.reset();
    }
  }

  private async login(): Promise<void> {
    const problem = loginProblem(this.identifier(), this.password());
    if (problem) return this.toasts.error(problem);
    const raw = this.identifier().trim();
    const identifier = isEmail(raw) ? raw : (normalizePhone(raw) ?? raw);
    await this.run(async () => {
      await firstValueFrom(this.auth.loginWithPassword(identifier, this.password()));
      this.signedIn.emit();
    });
  }

  /** The API creates an account only for a phone number that received a code, so that comes first. */
  private async continueRegistration(): Promise<void> {
    const phone = normalizePhone(this.phone());
    const problem = registerProblem(
      {
        fullName: this.fullName(),
        phone: this.phone(),
        email: this.email(),
        password: this.password(),
      },
      phone !== null,
    );
    if (problem) return this.toasts.error(problem);
    // Texts are limited per number, so correcting another field keeps the code that was already sent.
    if (phone === this.codeSentTo) return this.mode.set('register-code');
    await this.sendRegisterCode();
  }

  protected async sendRegisterCode(): Promise<void> {
    const phone = normalizePhone(this.phone());
    if (!phone) return this.toasts.error(WRONG_PHONE);
    await this.run(async () => {
      await firstValueFrom(this.auth.requestOtp(phone, 'register'));
      this.codeSentTo = phone;
      this.code.set('');
      this.mode.set('register-code');
    });
  }

  private async register(): Promise<void> {
    const phone = normalizePhone(this.phone());
    const problem = codeProblem(this.code());
    if (problem || !phone) return this.toasts.error(problem ?? WRONG_PHONE);
    await this.run(async () => {
      await firstValueFrom(
        this.auth.register({
          full_name: this.fullName().trim(),
          phone,
          code: normalizeCode(this.code()),
          email: this.email().trim() || null,
          password: this.password(),
        }),
      );
      this.signedIn.emit();
    });
  }

  private async requestReset(): Promise<void> {
    const phone = normalizePhone(this.phone());
    if (!phone) return this.toasts.error(WRONG_PHONE);
    await this.run(async () => {
      await firstValueFrom(this.auth.requestOtp(phone, 'reset'));
      this.code.set('');
      this.password.set('');
      this.mode.set('reset');
    });
  }

  private async reset(): Promise<void> {
    const phone = normalizePhone(this.phone());
    const problem = resetProblem(this.code(), this.password());
    if (problem || !phone) return this.toasts.error(problem ?? WRONG_PHONE);
    await this.run(async () => {
      const code = normalizeCode(this.code());
      await firstValueFrom(this.auth.resetPassword(phone, code, this.password()));
      this.toasts.success(AUTH_TEXT.passwordSet);
      this.identifier.set(phone);
      this.password.set('');
      this.mode.set('login');
    });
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
