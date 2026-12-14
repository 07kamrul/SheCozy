import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { errorMessage } from '@shecozy/core/api';
import { AdminAuth } from '../../core/admin-auth';

/** Same-origin admin paths only (blocks //evil.com style open redirects). */
export function safeAdminReturn(raw: string | null | undefined): string {
  if (
    !raw ||
    !raw.startsWith('/') ||
    raw.startsWith('//') ||
    raw.startsWith('/\\') ||
    raw.startsWith('/login')
  )
    return '/';
  return raw;
}

@Component({
  selector: 'sca-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen items-center justify-center bg-gray-50 p-4">
      <form
        class="card w-full max-w-sm space-y-4 p-6 shadow-sm"
        novalidate
        (submit)="$event.preventDefault(); submit()"
      >
        <div class="text-center">
          <p class="text-2xl font-bold"><span class="text-brand-500">She</span>Cozy</p>
          <p class="text-sm text-muted">Staff sign in</p>
        </div>
        <label class="block">
          <span class="label">Email or phone</span>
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
        @if (error()) {
          <p class="field-error" role="alert">{{ error() }}</p>
        }
        <button class="btn-primary w-full py-3" [disabled]="busy()">
          {{ busy() ? 'Signing in…' : 'Sign in' }}
        </button>
      </form>
    </div>
  `,
})
export class LoginPage {
  private readonly auth = inject(AdminAuth);
  private readonly router = inject(Router);

  readonly returnUrl = input<string | undefined>();
  protected readonly identifier = signal('');
  protected readonly password = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    if (this.auth.isLoggedIn()) void this.router.navigateByUrl('/');
  }

  protected async submit(): Promise<void> {
    const identifier = this.identifier().trim();
    if (!identifier || !this.password()) {
      this.error.set('Enter your email/phone and password.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.login(identifier, this.password());
      if (!this.auth.isLoggedIn()) throw new Error('not staff');
      this.password.set('');
      await this.router.navigateByUrl(safeAdminReturn(this.returnUrl()));
    } catch (err) {
      this.error.set(
        err instanceof Error && err.message === 'not staff'
          ? 'This account has no staff access.'
          : errorMessage(err),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
