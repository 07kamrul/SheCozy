import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TPipe } from '../core/t.pipe';

const DISMISS_KEY = 'sc_top_banner_dismissed';

/** Full-width dismissible announcement strip above the header (reference .top-banner). */
@Component({
  selector: 'sc-top-banner',
  imports: [RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!dismissed()) {
      <div
        class="relative bg-gradient-to-r from-brand-600 via-brand-500 to-brand-600 text-white"
        role="region"
        aria-label="Store announcement"
      >
        <div class="container-sc flex min-h-9 items-center justify-center pr-8 text-center">
          <a
            routerLink="/app"
            class="py-1.5 text-[11px] font-semibold tracking-wide hover:underline sm:text-xs"
          >
            {{ 'banner.promo' | t }}
          </a>
        </div>
        <button
          type="button"
          class="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-lg leading-none text-white/90 hover:bg-white/15 hover:text-white"
          [attr.aria-label]="'banner.dismiss' | t"
          (click)="dismiss()"
        >
          ×
        </button>
      </div>
    }
  `,
})
export class TopBannerComponent {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly dismissed = signal(this.readDismissed());

  protected dismiss(): void {
    this.dismissed.set(true);
    if (this.isBrowser) {
      try {
        sessionStorage.setItem(DISMISS_KEY, '1');
      } catch {
        /* ignore storage restrictions */
      }
    }
  }

  private readDismissed(): boolean {
    if (!this.isBrowser) return false;
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  }
}
