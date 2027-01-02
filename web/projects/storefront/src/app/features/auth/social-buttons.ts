import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { firstValueFrom } from 'rxjs';

import { ApiFailure, errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { I18nStore } from '../../core/i18n.store';
import { SettingsStore } from '../../core/settings.store';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { AUTH_TEXT } from './auth.text';
import { facebookLogin, loadFacebook, renderGoogleButton } from './social-sdk';

/** Google / Facebook sign-in. Renders nothing when neither provider is configured or the API says it is disabled. */
@Component({
  selector: 'sc-social-buttons',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <div class="mt-6">
        <p class="mb-3 text-center text-xs uppercase text-muted">{{ text.orWith | t }}</p>
        <div class="space-y-3">
          @if (googleId()) {
            <div #google class="flex min-h-10 justify-center"></div>
          }
          @if (facebookId()) {
            <button
              type="button"
              class="btn w-full bg-[#1877f2] text-white hover:opacity-90"
              [disabled]="busy()"
              (click)="facebook()"
            >
              {{ text.withFacebook | t }}
            </button>
          }
        </div>
      </div>
    }
  `,
})
export class SocialButtonsComponent {
  private readonly auth = inject(AuthStore);
  private readonly toasts = inject(Toasts);
  private readonly i18n = inject(I18nStore);
  protected readonly text = AUTH_TEXT;
  private readonly settings = inject(SettingsStore).settings;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Emitted after tokens were stored, same as a successful OTP verify. */
  readonly signedIn = output<void>();

  private readonly googleHost = viewChild<ElementRef<HTMLElement>>('google');
  private readonly disabled = signal(false);
  protected readonly busy = signal(false);
  protected readonly googleId = computed(() => this.settings().social_login.google_client_id);
  protected readonly facebookId = computed(() => this.settings().social_login.facebook_app_id);
  protected readonly visible = computed(
    () => this.isBrowser && !this.disabled() && !!(this.googleId() || this.facebookId()),
  );

  constructor() {
    effect(() => {
      const host = this.googleHost()?.nativeElement;
      const id = this.googleId();
      const locale = this.i18n.locale();
      if (!host || !id) return;
      renderGoogleButton(host, id, locale, (token) => void this.submit('google', token)).catch(() =>
        this.disabled.set(true),
      );
    });
    effect(() => {
      const id = this.facebookId();
      if (id && this.isBrowser) loadFacebook(id).catch(() => this.disabled.set(true));
    });
  }

  protected async facebook(): Promise<void> {
    this.busy.set(true);
    try {
      const token = await facebookLogin();
      if (token) await this.submit('facebook', token);
    } catch {
      this.toasts.error(AUTH_TEXT.facebookDown);
    } finally {
      this.busy.set(false);
    }
  }

  private async submit(provider: 'google' | 'facebook', token: string): Promise<void> {
    try {
      await firstValueFrom(this.auth.loginWithSocial({ provider, token }));
      this.signedIn.emit();
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'SOCIAL_LOGIN_DISABLED')
        this.disabled.set(true);
      else this.toasts.error(errorMessage(err));
    }
  }
}
