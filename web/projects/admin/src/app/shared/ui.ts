import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { errorMessage } from '@shecozy/core/api';
import { Toasts } from '@shecozy/core/toasts';

const TONE: Record<string, string> = {
  // orders
  pending: 'bg-amber-100 text-amber-800',
  payment_pending: 'bg-amber-100 text-amber-800',
  on_hold: 'bg-orange-100 text-orange-800',
  confirmed: 'bg-blue-100 text-blue-800',
  processing: 'bg-indigo-100 text-indigo-800',
  shipped: 'bg-purple-100 text-purple-800',
  delivered: 'bg-green-100 text-green-800',
  delivery_failed: 'bg-red-100 text-red-700',
  returned: 'bg-gray-200 text-gray-700',
  cancelled: 'bg-gray-200 text-gray-600',
  // payments / generic
  paid: 'bg-green-100 text-green-800',
  unpaid: 'bg-amber-100 text-amber-800',
  refunded: 'bg-gray-200 text-gray-700',
  failed: 'bg-red-100 text-red-700',
  active: 'bg-green-100 text-green-800',
  draft: 'bg-gray-100 text-gray-700',
  archived: 'bg-gray-200 text-gray-500',
  blocked: 'bg-red-100 text-red-700',
  published: 'bg-green-100 text-green-800',
  hidden: 'bg-gray-200 text-gray-600',
  rejected: 'bg-red-100 text-red-700',
  requested: 'bg-amber-100 text-amber-800',
  approved: 'bg-blue-100 text-blue-800',
  received: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-green-100 text-green-800',
  ordered: 'bg-blue-100 text-blue-800',
  partially_received: 'bg-indigo-100 text-indigo-800',
};

export function statusTone(status: string | null | undefined): string {
  return TONE[status ?? ''] ?? 'bg-gray-100 text-gray-700';
}

@Component({
  selector: 'sca-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge capitalize" [class]="tone()">{{ label() }}</span>`,
})
export class StatusBadgeComponent {
  readonly value = input.required<string>();
  protected readonly tone = computed(() => statusTone(this.value()));
  protected readonly label = computed(() => this.value().replaceAll('_', ' '));
}

/**
 * Busy flag + error toast around async actions, so pages don't repeat try/catch/finally.
 * Must be created in an injection context (field initialiser).
 */
export function actionRunner() {
  const toasts = inject(Toasts);
  const busy = signal(false);
  async function run(action: () => Promise<unknown>, successMessage?: string): Promise<boolean> {
    if (busy()) return false;
    busy.set(true);
    try {
      await action();
      if (successMessage) toasts.success(successMessage);
      return true;
    } catch (err) {
      toasts.error(errorMessage(err));
      return false;
    } finally {
      busy.set(false);
    }
  }
  return { busy: busy.asReadonly(), run };
}
