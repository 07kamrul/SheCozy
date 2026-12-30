import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';

const DISMISS_KEY = 'sc_top_banner_dismissed';

/** Dismissible announcement strip with a lace edge, above the header. */
@Component({
  selector: 'sc-top-banner',
  imports: [IconComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!dismissed()) {
      <div
        class="lace-below bg-brand-100 [--lace:var(--color-brand-100)]"
        role="region"
        [attr.aria-label]="'banner.label' | t"
      >
        <div class="container-sc flex min-h-10 items-center justify-center pr-12 text-center">
          <a routerLink="/app" class="py-2 text-xs font-medium hover:underline sm:text-[13px]">
            {{ 'banner.promo' | t }}
          </a>
        </div>
        <button
          type="button"
          class="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full transition hover:bg-white/50"
          [attr.aria-label]="'banner.dismiss' | t"
          (click)="dismiss()"
        >
          <sc-icon name="x" class="size-4" />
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
