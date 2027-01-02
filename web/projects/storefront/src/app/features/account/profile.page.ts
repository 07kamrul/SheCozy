import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { messageOf } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { AccountService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { PasswordCardComponent } from './password-card';
import { PROFILE_TEXT } from './profile.text';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'sc-profile-page',
  imports: [PasswordCardComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-3xl space-y-6">
      <h1 class="page-title">{{ text.title | t }}</h1>
      <form class="card space-y-4 p-5 sm:p-6" novalidate (submit)="$event.preventDefault(); save()">
        <h2 class="card-title">{{ text.details | t }}</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="label">{{ text.name | t }}</span>
            <input
              class="input"
              maxlength="80"
              autocomplete="name"
              [value]="name()"
              (input)="name.set($any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">{{ 'contact.phone' | t }}</span>
            <input
              class="input bg-gray-100 text-muted"
              aria-describedby="phone-note"
              [value]="auth.user()?.phone ?? ''"
              disabled
            />
          </label>
        </div>
        <p id="phone-note" class="text-xs text-muted">{{ text.phoneNote | t }}</p>
        <label class="block">
          <span class="label">{{ 'contact.emailOptional' | t }}</span>
          <input
            class="input"
            type="email"
            maxlength="120"
            autocomplete="email"
            [value]="email()"
            (input)="email.set($any($event.target).value)"
          />
        </label>
        <button class="btn-primary" [disabled]="busy()">
          {{ (busy() ? text.saving : text.save) | t }}
        </button>
      </form>
      @if (auth.user()?.phone) {
        <sc-password-card />
      }
    </div>
  `,
})
export class ProfilePage {
  protected readonly auth = inject(AuthStore);
  private readonly account = inject(AccountService);
  private readonly toasts = inject(Toasts);
  protected readonly text = PROFILE_TEXT;

  protected readonly name = signal(this.auth.user()?.full_name ?? '');
  protected readonly email = signal(this.auth.user()?.email ?? '');
  protected readonly busy = signal(false);

  constructor() {
    inject(Seo).set(messageOf('account.profile'));
  }

  protected async save(): Promise<void> {
    const fullName = this.name().trim();
    const email = this.email().trim();
    if (fullName.length < 2) {
      this.toasts.error(messageOf('contact.needsName'));
      return;
    }
    if (email && !EMAIL_PATTERN.test(email)) {
      this.toasts.error(PROFILE_TEXT.wrongEmail);
      return;
    }
    this.busy.set(true);
    try {
      const user = await firstValueFrom(
        this.account.updateProfile({ full_name: fullName, email: email || null }),
      );
      this.auth.setUser(user);
      this.toasts.success(PROFILE_TEXT.saved);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
