import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { resetProblem } from '../auth/auth-rules';
import { AUTH_TEXT } from '../auth/auth.text';
import { normalizeCode } from '../checkout/checkout.logic';

/** Sets a new password with a code sent by SMS, so it also works for shoppers who never had one. */
@Component({
  selector: 'sc-password-card',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <form
      class="card-soft space-y-4 p-5 sm:p-6"
      (submit)="$event.preventDefault(); isCodeSent() ? change() : sendCode()"
    >
      <h2 class="card-title">{{ text.changePassword | t }}</h2>
      @if (isCodeSent()) {
        <p class="text-sm">
          {{ text.codeSentTo | t }} <b>{{ auth.user()?.phone }}</b>
        </p>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="label">{{ text.code | t }}</span>
            <input
              class="input tracking-widest"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              [value]="code()"
              (input)="code.set($any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">{{ text.newPassword | t }}</span>
            <input
              class="input"
              type="password"
              autocomplete="new-password"
              maxlength="128"
              [placeholder]="text.passwordLength | t"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
            />
          </label>
        </div>
        @if (debugCode()) {
          <p class="text-xs text-muted">{{ 'otp.devCode' | t: { code: debugCode()! } }}</p>
        }
        <div class="flex flex-wrap items-center gap-3">
          <button class="btn-outline" [disabled]="busy()">{{ text.updatePassword | t }}</button>
          <button
            type="button"
            class="min-h-11 px-2 text-sm font-bold underline underline-offset-4 disabled:opacity-50"
            [disabled]="busy()"
            (click)="sendCode()"
          >
            {{ text.sendNewCode | t }}
          </button>
        </div>
      } @else {
        <p class="text-sm text-muted">{{ text.confirmByCode | t }}</p>
        <button class="btn-outline" [disabled]="busy()">
          {{ (busy() ? text.sending : text.sendCode) | t }}
        </button>
      }
    </form>
  `,
})
export class PasswordCardComponent {
  protected readonly auth = inject(AuthStore);
  private readonly toasts = inject(Toasts);
  protected readonly text = AUTH_TEXT;
  protected readonly isCodeSent = signal(false);
  protected readonly debugCode = signal<string | null>(null);
  protected readonly code = signal('');
  protected readonly password = signal('');
  protected readonly busy = signal(false);

  protected sendCode(): Promise<void> {
    return this.run(async (phone) => {
      const sent = await firstValueFrom(this.auth.requestOtp(phone, 'reset'));
      this.debugCode.set(sent.debug_code);
      this.isCodeSent.set(true);
    });
  }

  protected async change(): Promise<void> {
    const problem = resetProblem(this.code(), this.password());
    if (problem) return this.toasts.error(problem);
    await this.run(async (phone) => {
      const password = this.password();
      await firstValueFrom(this.auth.resetPassword(phone, normalizeCode(this.code()), password));
      // The code is used up now, whatever happens next.
      this.isCodeSent.set(false);
      this.code.set('');
      this.password.set('');
      // The API ends every open session after a reset, this one too.
      try {
        await firstValueFrom(this.auth.loginWithPassword(phone, password));
        this.toasts.success(AUTH_TEXT.passwordUpdated);
      } catch {
        this.toasts.error(AUTH_TEXT.signInAgain);
      }
    });
  }

  private async run(action: (phone: string) => Promise<void>): Promise<void> {
    const phone = this.auth.user()?.phone;
    if (!phone) return;
    this.busy.set(true);
    try {
      await action(phone);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
