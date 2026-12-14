import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { Toasts } from '../core/toasts';

@Component({
  selector: 'sc-toast-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6"
      aria-live="polite"
    >
      @for (t of toasts.items(); track t.id) {
        <div
          class="pointer-events-auto flex max-w-md items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg"
          [class.bg-green-600]="t.kind === 'success'"
          [class.bg-red-600]="t.kind === 'error'"
          [class.bg-ink]="t.kind === 'info'"
          role="status"
        >
          <span class="flex-1">{{ t.text }}</span>
          <button
            class="opacity-80 hover:opacity-100"
            aria-label="Dismiss"
            (click)="toasts.dismiss(t.id)"
          >
            ✕
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastHostComponent {
  protected readonly toasts = inject(Toasts);
}
