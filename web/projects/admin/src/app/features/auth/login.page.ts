import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { errorMessage } from '@shecozy/core/api';
import { AdminAuth } from '../../core/admin-auth';
import { IconComponent } from '../../shared/icon';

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
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen flex-col items-center justify-center bg-cream px-4 py-10">
      <form
        class="card w-full max-w-[420px] space-y-5 rounded-2xl p-7 shadow-[0_8px_30px_rgba(56,33,44,0.06)] sm:p-8"
        novalidate
        (submit)="$event.preventDefault(); submit()"
      >
        <div class="text-center">
          <div class="inline-flex items-center justify-center gap-2">
            <span class="text-2xl font-bold tracking-tight text-brand-500">SheCozy</span>
            <span class="rounded-md bg-sidebar px-2.5 py-0.5 text-xs font-bold text-white">
              Admin
            </span>
          </div>
          <h1 class="mt-3 text-xl font-bold text-ink">Staff sign in</h1>
          <p class="mt-1.5 text-xs leading-relaxed text-muted sm:text-sm">
            Enter your store credentials to access orders, inventory, and reports.
          </p>
        </div>

        <div class="space-y-4">
          <label class="block">
            <span class="label">Email or phone</span>
            <input
              class="input py-2.5"
              autocomplete="username"
              placeholder="owner@shecozy.bd"
              [value]="identifier()"
              (input)="identifier.set($any($event.target).value)"
            />
          </label>

          <label class="block">
            <span class="label">Password</span>
            <div class="relative">
              <input
                class="input py-2.5 pr-10"
                [type]="showPassword() ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="••••••••"
                [value]="password()"
                (input)="password.set($any($event.target).value)"
              />
              <button
                type="button"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted transition hover:text-ink"
                [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
                [attr.aria-pressed]="showPassword()"
                (click)="showPassword.set(!showPassword())"
              >
                <sca-icon [name]="showPassword() ? 'eye-off' : 'eye'" [size]="17" />
              </button>
            </div>
          </label>
        </div>

        @if (error()) {
          <div
            class="flex items-start gap-2 rounded-lg border border-error/25 bg-error-soft/60 px-3 py-2.5 text-xs font-medium text-[#93000a]"
            role="alert"
          >
            <sca-icon name="alert" [size]="15" class="mt-0.5 shrink-0" />
            <span>{{ error() }}</span>
          </div>
        }

        <button class="btn-primary w-full py-3 text-sm" [disabled]="busy()">
          <span>{{ busy() ? 'Signing in…' : 'Sign in' }}</span>
          @if (!busy()) {
            <sca-icon name="arrow-right" [size]="16" />
          }
        </button>
      </form>

      <p class="mt-5 text-center text-xs text-muted">
        Protected store operations portal · SheCozy Bangladesh
      </p>
    </div>
  `,
})
export class LoginPage {
  private readonly auth = inject(AdminAuth);
  private readonly router = inject(Router);

  readonly returnUrl = input<string | undefined>();
  protected readonly identifier = signal('');
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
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
