import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { DeliveryStore } from '../core/delivery.store';
import { I18nStore } from '../core/i18n.store';
import { IconComponent, IconName } from '../shared/icon';

interface ShopPromise {
  icon: IconName;
  title: string;
  text: string;
}

/** What every order comes with. Delivery times are the ones set in admin under Shipping zones. */
@Component({
  selector: 'sc-promises',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
      @for (promise of promises(); track promise.icon) {
        <li class="flex flex-col items-center gap-3 text-center lg:flex-row lg:text-left">
          <span
            class="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-600"
          >
            <sc-icon [name]="promise.icon" class="size-6" />
          </span>
          <span>
            <b class="block text-[15px] font-semibold">{{ promise.title }}</b>
            <span class="text-sm text-muted">{{ promise.text }}</span>
          </span>
        </li>
      }
    </ul>
  `,
})
export class PromisesComponent {
  private readonly i18n = inject(I18nStore);
  private readonly days = inject(DeliveryStore).days;

  protected readonly promises = computed<readonly ShopPromise[]>(() => {
    const t = this.i18n.t.bind(this.i18n);
    const days = this.days();
    return [
      {
        icon: 'truck',
        title: t('promise.delivery'),
        text: days
          ? t('promise.deliveryDays', { min: days.min, max: days.max })
          : t('promise.deliveryAnywhere'),
      },
      { icon: 'hand-coins', title: t('promise.cod'), text: t('promise.codText') },
      { icon: 'package', title: t('promise.packaging'), text: t('promise.packagingText') },
      { icon: 'refresh-ccw', title: t('promise.exchange'), text: t('promise.exchangeText') },
    ];
  });
}
