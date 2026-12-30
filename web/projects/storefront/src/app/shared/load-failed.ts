import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { TPipe } from '../core/t.pipe';

/** Stands in for a pop-up whose code could not be loaded: a lost connection, or a new version of the shop. */
@Component({
  selector: 'sc-load-failed',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Above the cookie and install cards, which sit in the same place.
  template: `
    <div
      class="fixed inset-x-3 bottom-20 z-[56] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-line bg-white p-5 shadow-xl lg:bottom-4"
      role="alert"
    >
      <p class="text-sm">{{ 'common.loadFailed' | t }}</p>
      <button type="button" class="btn-primary shrink-0" (click)="refresh()">
        {{ 'common.refresh' | t }}
      </button>
    </div>
  `,
})
export class LoadFailedComponent {
  private readonly doc = inject(DOCUMENT);

  protected refresh(): void {
    this.doc.location.reload();
  }
}
