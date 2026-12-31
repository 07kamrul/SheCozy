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
import { Toasts } from '../../core/toasts';
import { normalizePhone } from '../checkout/checkout.logic';
import { codeProblem, isEmail, loginProblem, registerProblem, resetProblem } from './auth-rules';

type Mode = 'login' | 'register' | 'register-code' | 'forgot' | 'reset';

/** Password sign-in, registration and the SMS-code password reset (there is no "forgot" endpoint). */
@Component({
  selector: 'sc-password-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="mt-5 space-y-4" (submit)="$event.preventDefault(); submit()">
      @switch (mode()) {
        @case ('login') {
          <label class="block">
            <span class="label">Mobile number or email</span>
            <input
              class="input"
              autocomplete="username"
              [value]="identifier()"
              (input)="identifier.set($any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">Password</span>
            <input
              class="input"
              type="password"
              autocomplete="current-password"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
            />
          </label>
          <button class="btn-primary w-full" [disabled]="busy()">
            {{ busy() ? 'Signing in…' : 'Sign in' }}
          </button>
          <div class="flex justify-between text-sm">
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
              (click)="mode.set('forgot')"
            >
              Forgot password?
            </button>
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
              (click)="mode.set('register')"
            >
              Create account
            </button>
          </div>
        }
        @case ('register') {
          <label class="block"
            ><span class="label">Full name</span>
            <input
              class="input"
              autocomplete="name"
              maxlength="120"
              [value]="fullName()"
              (input)="fullName.set($any($event.target).value)"
          /></label>
          <label class="block"
            ><span class="label">Mobile number</span>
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
            ><span class="label">Email (optional)</span>
            <input
              class="input"
              type="email"
              autocomplete="email"
              [value]="email()"
              (input)="email.set($any($event.target).value)"
          /></label>
          <label class="block"
            ><span class="label">Password (8+ characters)</span>
            <input
              class="input"
              type="password"
              autocomplete="new-password"
              maxlength="128"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
          /></label>
          <button class="btn-primary w-full" [disabled]="busy()">
            {{ busy() ? 'Sending code…' : 'Create account' }}
          </button>
          <button
            type="button"
            class="w-full text-sm min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
            (click)="mode.set('login')"
          >
            I already have an account
          </button>
        }
        @case ('register-code') {
          <p class="text-sm">
            Code sent to <b>{{ phone() }}</b>
          </p>
          <label class="block"
            ><span class="label">6-digit code</span>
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
            {{ busy() ? 'Creating…' : 'Create account' }}
          </button>
          <div class="flex justify-between text-sm">
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
              (click)="mode.set('register')"
            >
              Change details
            </button>
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
              [disabled]="busy()"
              (click)="sendRegisterCode()"
            >
              Resend code
            </button>
          </div>
        }
        @case ('forgot') {
          <p class="text-sm text-muted">
            Enter your mobile number and we will text you a 6-digit code to set a new password.
          </p>
          <label class="block"
            ><span class="label">Mobile number</span>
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
            {{ busy() ? 'Sending…' : 'Send code' }}
          </button>
          <button
            type="button"
            class="w-full text-sm min-h-8 font-bold text-brand-500 underline-offset-4 hover:underline"
            (click)="mode.set('login')"
          >
            Back to sign in
          </button>
        }
        @case ('reset') {
          <p class="text-sm">
            Code sent to <b>{{ phone() }}</b>
          </p>
          <label class="block"
            ><span class="label">6-digit code</span>
            <input
              class="input text-center text-lg tracking-[0.5em]"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              [value]="code()"
              (input)="code.set($any($event.target).value)"
          /></label>
          <label class="block"
            ><span class="label">New password (8+ characters)</span>
            <input
              class="input"
              type="password"
              autocomplete="new-password"
              maxlength="128"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
          /></label>
          <button class="btn-primary w-full" [disabled]="busy()">
            {{ busy() ? 'Saving…' : 'Set new password' }}
          </button>
        }
      }
    </form>
  `,
})
export class PasswordPanelComponent {
  private readonly auth = inject(AuthStore);
  private readonly toasts = inject(Toasts);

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
    if (!phone) return this.toasts.error('Enter a valid Bangladeshi mobile number (01XXXXXXXXX).');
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
    if (problem || !phone) return this.toasts.error(problem ?? 'Enter a valid mobile number.');
    await this.run(async () => {
      await firstValueFrom(
        this.auth.register({
          full_name: this.fullName().trim(),
          phone,
          code: this.code().trim(),
          email: this.email().trim() || null,
          password: this.password(),
        }),
      );
      this.signedIn.emit();
    });
  }

  private async requestReset(): Promise<void> {
    const phone = normalizePhone(this.phone());
    if (!phone) return this.toasts.error('Enter a valid Bangladeshi mobile number (01XXXXXXXXX).');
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
    if (problem || !phone) return this.toasts.error(problem ?? 'Enter a valid mobile number.');
    await this.run(async () => {
      await firstValueFrom(this.auth.resetPassword(phone, this.code().trim(), this.password()));
      this.toasts.success('Password updated. Please sign in.');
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
