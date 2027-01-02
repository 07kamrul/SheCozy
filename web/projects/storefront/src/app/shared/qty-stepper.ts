import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { NumPipe } from '../core/format';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from './icon';

/** The most the API accepts of one item (MAX_QTY_PER_LINE in the cart service). */
export const MAX_QTY = 10;

const STEP_BUTTON =
  'flex size-10 pointer-coarse:size-11 items-center justify-center rounded-full transition hover:bg-brand-100 hover:text-brand-600 disabled:opacity-40 disabled:hover:bg-transparent';

/** Quantity between two buttons, from 1 up to what is available, but at most MAX_QTY. */
@Component({
  selector: 'sc-qty-stepper',
  imports: [IconComponent, NumPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="inline-flex items-center rounded-full border border-line bg-white"
      role="group"
      [attr.aria-label]="'product.qty' | t"
    >
      <button
        type="button"
        [class]="button"
        [disabled]="disabled() || qty() <= 1 || limit() < 1"
        [attr.aria-label]="'cart.less' | t"
        (click)="qtyChange.emit(less())"
      >
        <sc-icon name="minus" class="size-4" />
      </button>
      <span class="min-w-6 text-center text-sm font-semibold" aria-live="polite">{{
        qty() | num
      }}</span>
      <button
        type="button"
        [class]="button"
        [disabled]="disabled() || qty() >= limit()"
        [attr.aria-label]="'cart.oneMore' | t"
        (click)="qtyChange.emit(qty() + 1)"
      >
        <sc-icon name="plus" class="size-4" />
      </button>
    </div>
  `,
})
export class QtyStepperComponent {
  readonly qty = input.required<number>();
  readonly max = input.required<number>();
  readonly disabled = input(false);
  readonly qtyChange = output<number>();
  protected readonly limit = computed(() => Math.min(MAX_QTY, this.max()));
  /** One less, or straight down to what is left: the API refuses anything above that. */
  protected readonly less = computed(() => Math.min(this.qty() - 1, this.limit()));
  protected readonly button = STEP_BUTTON;
}
