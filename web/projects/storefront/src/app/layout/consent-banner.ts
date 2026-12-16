import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ConsentStore } from '../core/consent.store';
import { TPipe } from '../core/t.pipe';

@Component({
  selector: 'sc-consent-banner',
  imports: [RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (consent.needsChoice()) {
      <div
        class="fixed inset-x-3 bottom-20 z-[55] mx-auto max-w-xl rounded-lg border border-line bg-white p-4 shadow-xl lg:bottom-4"
        role="dialog"
        aria-label="Cookie preferences"
      >
        <p class="text-sm">
          {{ 'consent.text' | t }}
          <a routerLink="/page/privacy-policy" class="font-semibold text-brand-600 underline">{{
            'consent.learnMore' | t
          }}</a>
        </p>
        <div class="mt-3 flex justify-end gap-2">
          <button type="button" class="btn-outline px-3 py-1.5" (click)="consent.decline()">
            {{ 'consent.decline' | t }}
          </button>
          <button type="button" class="btn-primary px-3 py-1.5" (click)="consent.accept()">
            {{ 'consent.accept' | t }}
          </button>
        </div>
      </div>
    }
  `,
})
export class ConsentBannerComponent {
  protected readonly consent = inject(ConsentStore);
}
