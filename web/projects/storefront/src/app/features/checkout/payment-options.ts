import { ChangeDetectionStrategy, Component, model } from '@angular/core';

import { PaymentMethod } from '../../core/api.types';
import { PAYMENT_OPTIONS } from './checkout.logic';

/** Look of a radio button in a box: blush with a strong edge when it is the chosen one. */
export function choiceBox(isChosen: boolean): string {
  return (
    'flex cursor-pointer gap-3 rounded-md border p-4 text-sm transition ' +
    (isChosen
      ? 'border-brand-500 bg-brand-100 ring-1 ring-brand-500'
      : 'border-line bg-brand-50 hover:border-brand-300')
  );
}

/** Ways to pay, one to choose. */
@Component({
  selector: 'sc-payment-options',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="space-y-2" role="radiogroup" aria-label="Payment method">
      @for (option of options; track option.value) {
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
            <b class="block">{{ option.label }}</b>
            <span class="text-xs text-muted">{{ option.hint }}</span>
          </span>
        </label>
      }
    </div>
  `,
})
export class PaymentOptionsComponent {
  readonly method = model.required<PaymentMethod>();
  protected readonly options = PAYMENT_OPTIONS;
  protected readonly box = choiceBox;
}
