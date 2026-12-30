import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ShippingZone } from '../../core/api.types';
import { DeliveryStore } from '../../core/delivery.store';
import { TakaPipe, formatTaka } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { MessageKey } from '../../core/i18n/en';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';

const BANGLA_NAMES: Readonly<Record<string, MessageKey>> = {
  inside_dhaka: 'zone.inside_dhaka',
  suburban_dhaka: 'zone.suburban_dhaka',
  outside_dhaka: 'zone.outside_dhaka',
};

/** Delivery times and prices as set in admin, how orders are packed, and whether this item can come back. */
@Component({
  selector: 'sc-delivery-info',
  imports: [IconComponent, RouterLink, TPipe, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-2xl space-y-6 text-[15px] leading-relaxed' },
  template: `
    @if (zones().length) {
      <ul class="divide-y divide-line rounded-2xl border border-line bg-white px-4 sm:px-5">
        @for (zone of zones(); track zone.id) {
          <li class="grid grid-cols-[1fr_auto] items-center gap-x-4 py-3">
            <span class="font-semibold">{{ name(zone) }}</span>
            <span class="row-start-2 text-sm text-muted">{{ days(zone) }}</span>
            <span class="text-right font-semibold">
              @if (+zone.base_fee > 0) {
                {{ zone.base_fee | taka }}
              } @else {
                {{ 'delivery.free' | t }}
              }
            </span>
            @if (zone.free_shipping_threshold && +zone.base_fee > 0) {
              <span class="row-start-2 text-right text-sm text-muted">{{ freeFrom(zone) }}</span>
            }
          </li>
        }
      </ul>
    }
    <p class="flex gap-3">
      <sc-icon name="truck" class="mt-0.5 text-brand-500" />{{ 'delivery.exact' | t }}
    </p>
    <p class="flex gap-3">
      <sc-icon name="package" class="mt-0.5 text-brand-500" />{{ 'delivery.packaging' | t }}
    </p>
    <div class="flex gap-3">
      <sc-icon name="refresh-ccw" class="mt-0.5 text-brand-500" />
      <p>
        {{ (isReturnable() ? 'delivery.returns' : 'delivery.noReturns') | t }}
        <a
          routerLink="/page/return-policy"
          class="font-semibold text-brand-600 underline underline-offset-4"
          >{{ 'delivery.policy' | t }}</a
        >
      </p>
    </div>
  `,
})
export class DeliveryInfoComponent {
  private readonly i18n = inject(I18nStore);
  protected readonly zones = inject(DeliveryStore).zones;
  readonly isReturnable = input(true);

  protected name({ code, name }: ShippingZone): string {
    const key = BANGLA_NAMES[code];
    return key && this.i18n.locale() === 'bn' ? this.i18n.t(key) : name;
  }

  protected days({ est_days_min: min, est_days_max: max }: ShippingZone): string {
    if (max === 1) return this.i18n.t('delivery.oneDay');
    return this.i18n.t('delivery.days', { days: min === max ? max : `${min}–${max}` });
  }

  protected freeFrom(zone: ShippingZone): string {
    return this.i18n.t('delivery.freeFrom', { amount: formatTaka(zone.free_shipping_threshold) });
  }
}
