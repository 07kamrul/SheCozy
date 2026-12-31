import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { DeliveryStore, zoneName } from '../core/delivery.store';
import { TakaPipe } from '../core/format';
import { I18nStore } from '../core/i18n.store';
import { TPipe } from '../core/t.pipe';

export interface Totals {
  subtotal: string;
  discount_total: string;
  shipping_fee: string;
  grand_total: string;
  coupon_code?: string | null;
}

/** What an order costs, line by line. */
@Component({
  selector: 'sc-order-totals',
  imports: [TPipe, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let costs = totals();
    <dl class="space-y-2 text-sm">
      <div class="flex justify-between gap-4">
        <dt class="text-muted">{{ 'cart.subtotal' | t }}</dt>
        <dd>{{ costs.subtotal | taka }}</dd>
      </div>
      @if (+costs.discount_total > 0) {
        <div class="flex justify-between gap-4 text-success">
          <dt>
            {{ 'cart.discount' | t }}
            @if (costs.coupon_code) {
              ({{ costs.coupon_code }})
            }
          </dt>
          <dd>−{{ costs.discount_total | taka }}</dd>
        </div>
      }
      <div class="flex justify-between gap-4">
        <dt class="text-muted">
          {{ 'cart.delivery' | t }}
          @if (zoneLabel(); as label) {
            ({{ label }})
          }
        </dt>
        <dd>
          {{ +costs.shipping_fee === 0 ? ('delivery.free' | t) : (costs.shipping_fee | taka) }}
        </dd>
      </div>
      <div class="flex justify-between gap-4 border-t border-line pt-3 text-xl font-bold">
        <dt class="text-plum">{{ 'cart.total' | t }}</dt>
        <dd class="text-brand-500">{{ costs.grand_total | taka }}</dd>
      </div>
    </dl>
  `,
})
export class OrderTotalsComponent {
  private readonly i18n = inject(I18nStore);
  private readonly zones = inject(DeliveryStore).zones;

  readonly totals = input.required<Totals>();
  /** Name of the delivery zone, as saved in admin. */
  readonly zone = input<string | null>(null);

  protected readonly zoneLabel = computed(() => {
    const name = this.zone();
    const zone = this.zones().find((z) => z.name === name);
    return zone ? zoneName(this.i18n, zone) : name;
  });
}
