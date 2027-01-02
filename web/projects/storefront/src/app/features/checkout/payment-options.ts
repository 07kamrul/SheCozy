import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';

import { PaymentMethod } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { PaymentMethodStore } from '../../core/payment-methods';
import { PAYMENT_OPTIONS } from './checkout.logic';

/** Look of a radio button in a box: blush with a strong edge when it is the chosen one. */
export function choiceBox(isChosen: boolean): string {
  return (
    'flex cursor-pointer gap-3 rounded-2xl border p-4 text-sm transition ' +
    (isChosen
      ? 'border-brand-500 bg-brand-100/75 ring-1 ring-brand-500/40'
      : 'border-line/70 bg-white hover:border-brand-300 hover:bg-brand-50/50')
  );
}

/** The ways to pay that work now, one to choose. */
@Component({
  selector: 'sc-payment-options',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div
      class="space-y-2"
      role="radiogroup"
      [attr.aria-label]="i18n.pick('Payment method', 'পেমেন্ট পদ্ধতি')"
    >
      @for (option of options(); track option.value) {
        <label [class]="box(method() === option.value)">
          <input
            type="radio"
            name="payment"
            class="mt-0.5 size-4 shrink-0 accent-brand-500"
            [value]="option.value"
            [checked]="method() === option.value"
            (change)="method.set(option.value)"
          />
          <span>
            <b class="block">{{ i18n.pick(option.label, option.labelBn) }}</b>
            <span class="text-xs text-muted">{{ i18n.pick(option.hint, option.hintBn) }}</span>
          </span>
        </label>
      }
    </div>
  `,
})
export class PaymentOptionsComponent {
  private readonly store = inject(PaymentMethodStore);
  protected readonly i18n = inject(I18nStore);

  readonly method = model.required<PaymentMethod>();
  protected readonly options = computed(() =>
    PAYMENT_OPTIONS.filter(({ value }) => this.store.available().includes(value)),
  );
  protected readonly box = choiceBox;

  constructor() {
    this.store.retryIfFailed();
  }
}
