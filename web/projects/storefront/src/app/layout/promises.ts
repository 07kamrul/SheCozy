import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';

import { DeliveryStore } from '../core/delivery.store';
import { I18nStore } from '../core/i18n.store';
import { IconComponent, IconName } from '../shared/icon';

interface ShopPromise {
  icon: IconName;
  title: string;
  text: string;
}

const WIDE = {
  list: 'grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4',
  item: 'flex flex-col items-center gap-3 text-center lg:flex-row lg:text-left',
  icon: 'size-12 bg-brand-100',
  iconSize: 'size-6',
  title: 'text-[15px]',
  text: 'text-sm',
};
const COMPACT = {
  list: 'grid grid-cols-2 gap-x-3 gap-y-4 rounded-2xl bg-brand-50 p-4',
  item: 'flex items-start gap-2.5',
  icon: 'size-9 bg-white',
  iconSize: 'size-[18px]',
  title: 'text-sm leading-snug',
  text: 'text-[13px] leading-snug',
};

/** What every order comes with. Delivery times are the ones set in admin under Shipping zones. */
@Component({
  selector: 'sc-promises',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let look = compact() ? small : wide;
    <ul [class]="look.list">
      @for (promise of promises(); track promise.icon) {
        <li [class]="look.item">
          <span
            class="flex shrink-0 items-center justify-center rounded-full text-brand-600"
            [class]="look.icon"
          >
            <sc-icon [name]="promise.icon" [class]="look.iconSize" />
          </span>
          <span>
            <b class="block font-semibold" [class]="look.title">{{ promise.title }}</b>
            <span class="text-muted" [class]="look.text">{{ promise.text }}</span>
          </span>
        </li>
      }
    </ul>
  `,
})
export class PromisesComponent {
  private readonly i18n = inject(I18nStore);
  private readonly days = inject(DeliveryStore).days;
  /** A small card for beside the buy buttons. */
  readonly compact = input(false, { transform: booleanAttribute });
  /** False on the page of something that can't come back. */
  readonly isReturnable = input(true);
  protected readonly wide = WIDE;
  protected readonly small = COMPACT;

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
      this.isReturnable()
        ? { icon: 'refresh-ccw', title: t('promise.exchange'), text: t('promise.exchangeText') }
        : { icon: 'refresh-ccw', title: t('promise.noReturn'), text: t('promise.noReturnText') },
    ];
  });
}
