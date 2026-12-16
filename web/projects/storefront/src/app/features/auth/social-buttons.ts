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
import { SettingsStore } from '../../core/settings.store';
import { Toasts } from '../../core/toasts';
import { socialLoginNotice } from './social-errors';
import { facebookLogin, loadFacebook, renderGoogleButton } from './social-sdk';

/** Google / Facebook sign-in. Renders nothing when neither provider is configured or the API says it is disabled. */
@Component({
  selector: 'sc-social-buttons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <div class="mt-6">
        <p class="mb-3 text-center text-xs uppercase text-muted">or continue with</p>
        <div class="space-y-3">
          @if (googleId()) { <div #google class="flex min-h-10 justify-center"></div> }
          @if (facebookId()) {
            <button type="button" class="btn w-full bg-[#1877f2] py-2.5 text-white hover:opacity-90" [disabled]="busy()" (click)="facebook()">
              Continue with Facebook
            </button>
          }
        </div>
        @if (notice(); as n) {
          <p class="mt-3 rounded-md bg-brand-50 p-3 text-sm" role="alert">{{ n }}</p>
        }
      </div>
    }
  `,
})
export class SocialButtonsComponent {
  private readonly auth = inject(AuthStore);
  private readonly toasts = inject(Toasts);
  private readonly settings = inject(SettingsStore).settings;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Emitted after tokens were stored, same as a successful OTP verify. */
  readonly signedIn = output<void>();

  private readonly googleHost = viewChild<ElementRef<HTMLElement>>('google');
  private readonly disabled = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly googleId = computed(() => this.settings().social_login.google_client_id);
  protected readonly facebookId = computed(() => this.settings().social_login.facebook_app_id);
  protected readonly visible = computed(
    () => this.isBrowser && !this.disabled() && !!(this.googleId() || this.facebookId()),
  );

  constructor() {
    effect(() => {
      const host = this.googleHost()?.nativeElement;
      const id = this.googleId();
      if (!host || !id) return;
      renderGoogleButton(host, id, (token) => void this.submit('google', token)).catch(() => this.disabled.set(true));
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
      this.toasts.error('Facebook sign-in is unavailable right now.');
    } finally {
      this.busy.set(false);
    }
  }

  private async submit(provider: 'google' | 'facebook', token: string): Promise<void> {
    this.notice.set(null);
    try {
      await firstValueFrom(this.auth.loginWithSocial({ provider, token }));
      this.signedIn.emit();
    } catch (err) {
      const friendly = socialLoginNotice(err);
      if (friendly) this.notice.set(friendly);
      else if (err instanceof ApiFailure && err.code === 'SOCIAL_LOGIN_DISABLED') this.disabled.set(true);
      else this.toasts.error(errorMessage(err));
    }
  }
}
