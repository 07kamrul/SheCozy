import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { Toasts } from '../../core/toasts';
import { resetProblem } from '../auth/auth-rules';

/** Sets a new password with a code sent by SMS, so it also works for shoppers who never had one. */
@Component({
  selector: 'sc-password-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <form
      class="card-soft space-y-4 p-5 sm:p-6"
      (submit)="$event.preventDefault(); isCodeSent() ? change() : sendCode()"
    >
      <h2 class="card-title">Change password</h2>
      @if (isCodeSent()) {
        <p class="text-sm">
          Code sent to <b>{{ auth.user()?.phone }}</b>
        </p>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="label">6-digit code</span>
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
            <span class="label">New password</span>
            <input
              class="input"
              type="password"
              autocomplete="new-password"
              maxlength="128"
              placeholder="At least 8 characters"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
            />
          </label>
        </div>
        @if (debugCode()) {
          <p class="text-xs text-muted">Dev code: {{ debugCode() }}</p>
        }
        <div class="flex flex-wrap items-center gap-3">
          <button class="btn-outline" [disabled]="busy()">Update password</button>
          <button
            type="button"
            class="min-h-11 px-2 text-sm font-bold underline underline-offset-4 disabled:opacity-50"
            [disabled]="busy()"
            (click)="sendCode()"
          >
            Send a new code
          </button>
        </div>
      } @else {
        <p class="text-sm text-muted">
          We will text a 6-digit code to your mobile number to confirm it is you.
        </p>
        <button class="btn-outline" [disabled]="busy()">
          {{ busy() ? 'Sending…' : 'Send code' }}
        </button>
      }
    </form>
  `,
})
export class PasswordCardComponent {
  protected readonly auth = inject(AuthStore);
  private readonly toasts = inject(Toasts);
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
      await firstValueFrom(this.auth.resetPassword(phone, this.code().trim(), this.password()));
      const password = this.password();
      // The code is used up now, whatever happens next.
      this.isCodeSent.set(false);
      this.code.set('');
      this.password.set('');
      // The API ends every open session after a reset, this one too.
      try {
        await firstValueFrom(this.auth.loginWithPassword(phone, password));
        this.toasts.success('Password updated');
      } catch {
        this.toasts.error('Your password was changed. Please log in again with the new one.');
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
