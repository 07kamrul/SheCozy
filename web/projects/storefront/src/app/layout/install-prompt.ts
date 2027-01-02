import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { PageContext } from '../core/page-context';
import { PwaInstallStore } from '../core/pwa-install.store';
import { TPipe } from '../core/t.pipe';

@Component({
  selector: 'sc-install-prompt',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pwa.showBanner()) {
      <div
        class="fixed inset-x-3 z-[45] mx-auto max-w-md rounded-lg border border-line bg-white p-5 shadow-xl lg:bottom-4 lg:left-auto lg:right-4"
        [class]="page.stickyBarVisible() ? 'bottom-36' : 'bottom-20'"
        role="dialog"
        [attr.aria-label]="'pwa.installTitle' | t"
      >
        <div class="flex items-start gap-3">
          <img src="/brand/icon-192.png" alt="" width="40" height="40" class="rounded-md" />
          <div class="flex-1 text-sm">
            <p class="font-bold">{{ 'pwa.installTitle' | t }}</p>
            <p class="text-muted">{{ 'pwa.installBody' | t }}</p>
          </div>
        </div>
        <div class="mt-3 flex justify-end gap-2">
          <button type="button" class="btn-outline" (click)="pwa.dismiss()">
            {{ 'pwa.dismiss' | t }}
          </button>
          <button type="button" class="btn-primary" (click)="pwa.install()">
            {{ 'pwa.install' | t }}
          </button>
        </div>
      </div>
    }
  `,
})
export class InstallPromptComponent {
  protected readonly pwa = inject(PwaInstallStore);
  protected readonly page = inject(PageContext);
}
