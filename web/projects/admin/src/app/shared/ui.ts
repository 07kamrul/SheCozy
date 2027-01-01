import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { errorMessage } from '@shecozy/core/api';
import { Toasts } from '@shecozy/core/toasts';

const TONE: Record<string, string> = {
  // orders
  pending: 'bg-warning-soft text-[#92400e]',
  payment_pending: 'bg-warning-soft text-[#92400e]',
  on_hold: 'bg-amber-100 text-amber-900',
  confirmed: 'bg-info-soft text-[#1e40af]',
  processing: 'bg-indigo-100 text-indigo-800',
  shipped: 'bg-shipped-soft text-[#5b21b6]',
  in_transit: 'bg-shipped-soft text-[#5b21b6]',
  delivered: 'bg-success-soft text-[#166534]',
  delivery_failed: 'bg-error-soft text-[#93000a]',
  returned: 'bg-surface-container text-muted',
  cancelled: 'bg-surface-container text-muted',
  // payments / generic
  paid: 'bg-success-soft text-[#166534]',
  succeeded: 'bg-success-soft text-[#166534]',
  unpaid: 'bg-warning-soft text-[#92400e]',
  refunded: 'bg-surface-container text-muted',
  failed: 'bg-error-soft text-[#93000a]',
  active: 'bg-success-soft text-[#166534]',
  draft: 'bg-surface-container text-muted',
  archived: 'bg-surface-container text-muted',
  blocked: 'bg-error-soft text-[#93000a]',
  published: 'bg-success-soft text-[#166534]',
  hidden: 'bg-surface-container text-muted',
  rejected: 'bg-error-soft text-[#93000a]',
  requested: 'bg-warning-soft text-[#92400e]',
  approved: 'bg-info-soft text-[#1e40af]',
  received: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-success-soft text-[#166534]',
  ordered: 'bg-info-soft text-[#1e40af]',
  partially_received: 'bg-indigo-100 text-indigo-800',
  subscribed: 'bg-success-soft text-[#166534]',
  unsubscribed: 'bg-surface-container text-muted',
};

export function statusTone(status: string | null | undefined): string {
  return TONE[status ?? ''] ?? 'bg-surface-container text-muted';
}

@Component({
  selector: 'sca-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge capitalize" [class]="tone()">
    <span class="size-1.5 rounded-full bg-current opacity-75" aria-hidden="true"></span>
    {{ label() }}
  </span>`,
})
export class StatusBadgeComponent {
  readonly value = input.required<string>();
  protected readonly tone = computed(() => statusTone(this.value()));
  protected readonly label = computed(() => this.value().replaceAll('_', ' '));
}

@Component({
  selector: 'sca-risk',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="badge tabular-nums" [class]="tone()" [attr.title]="reason() || null">
      @if (prefix()) {
        {{ prefix() }}
      }
      {{ score() }}
    </span>
  `,
})
export class RiskBadgeComponent {
  readonly score = input.required<number>();
  readonly prefix = input<string>('');
  readonly reason = input<string>('');
  protected readonly tone = computed(() => {
    const s = this.score();
    if (s >= 60) return 'bg-error-soft text-[#93000a]';
    if (s >= 30) return 'bg-warning-soft text-[#92400e]';
    return 'bg-success-soft text-[#166534]';
  });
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
