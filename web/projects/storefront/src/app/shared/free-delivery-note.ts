import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { Cart } from '../core/api.types';
import { DeliveryStore } from '../core/delivery.store';
import { formatTaka } from '../core/format';
import { I18nStore } from '../core/i18n.store';
import { IconComponent } from './icon';

/** What is still missing for free delivery: 0 when it is free, null when no area promises it. */
export function missingForFreeDelivery(
  cart: Pick<Cart, 'subtotal' | 'discount' | 'free_shipping'>,
  freeFrom: number | null,
): number | null {
  if (cart.free_shipping) return 0;
  if (freeFrom === null) return null;
  return Math.max(0, freeFrom - (Number(cart.subtotal) - Number(cart.discount)));
}

/** How far the cart is from free delivery, by the limit an admin sets under Shipping zones. */
@Component({
  selector: 'sc-free-delivery-note',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (missing() === 0) {
      <p
        class="flex items-center justify-center gap-2 rounded-md border border-line bg-white px-4 py-2.5 text-sm font-bold"
      >
        <sc-icon name="check" class="size-4 text-brand-500" />{{ i18n.t('cart.free') }}
      </p>
    } @else if (missing()) {
      <div class="space-y-2 rounded-md border border-line bg-white px-4 py-2.5 text-center text-sm">
        <p>{{ message() }}</p>
        <div class="h-1.5 overflow-hidden rounded-full bg-brand-100" aria-hidden="true">
          <div
            class="h-full rounded-full bg-brand-400 transition-[width] duration-500"
            [style.width.%]="share()"
          ></div>
        </div>
      </div>
    }
  `,
})
export class FreeDeliveryNoteComponent {
  protected readonly i18n = inject(I18nStore);
  private readonly freeFrom = inject(DeliveryStore).freeFrom;
  readonly cart = input.required<Cart>();

  protected readonly missing = computed(() => missingForFreeDelivery(this.cart(), this.freeFrom()));
  protected readonly message = computed(() =>
    this.i18n.t('cart.toFree', {
      amount: formatTaka(this.missing(), 'whole', this.i18n.locale()),
    }),
  );
  protected readonly share = computed(() => {
    const goal = this.freeFrom();
    return goal ? 100 - ((this.missing() ?? goal) / goal) * 100 : 0;
  });
}
