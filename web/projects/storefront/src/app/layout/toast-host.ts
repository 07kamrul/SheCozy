import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { PageContext } from '../core/page-context';
import { TPipe } from '../core/t.pipe';
import { Toast, Toasts } from '../core/toasts';
import { IconComponent, IconName } from '../shared/icon';

const LOOK: Readonly<Record<Toast['kind'], { icon: IconName; background: string }>> = {
  success: { icon: 'check', background: 'bg-success' },
  error: { icon: 'triangle-exclamation-point', background: 'bg-error' },
  info: { icon: 'heart', background: 'bg-ink' },
};

@Component({
  selector: 'sc-toast-host',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6"
      [class]="page.stickyBarVisible() ? 'bottom-36' : 'bottom-20'"
      aria-live="polite"
    >
      @for (toast of toasts.items(); track toast.id) {
        <div
          class="pointer-events-auto flex max-w-md items-center gap-3 rounded-full py-1 pl-5 pr-1 text-sm font-medium text-white shadow-lg"
          [class]="look[toast.kind].background"
          role="status"
        >
          <sc-icon [name]="look[toast.kind].icon" />
          <span class="flex-1 py-2">{{ toast.text }}</span>
          <button
            type="button"
            class="flex size-10 items-center justify-center rounded-full transition hover:bg-white/15"
            [attr.aria-label]="'common.dismiss' | t"
            (click)="toasts.dismiss(toast.id)"
          >
            <sc-icon name="x" class="size-4" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastHostComponent {
  protected readonly toasts = inject(Toasts);
  protected readonly page = inject(PageContext);
  protected readonly look = LOOK;
}
