import { Injectable, Pipe, PipeTransform, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { PaymentMethod } from './api.types';
import { I18nStore } from './i18n.store';
import { MessageKey } from './i18n/en';
import { PageData } from './page-data';
import { OrderService } from './services';

/** Every way to pay that the checkout knows. */
export const PAYMENT_METHODS: readonly { value: PaymentMethod; label: MessageKey }[] = [
  { value: 'cod', label: 'pay.cod' },
  { value: 'bkash', label: 'pay.bkash' },
  { value: 'sslcommerz', label: 'pay.sslcommerz' },
];

/** What the way to pay an order is called. One that is not known yet is shown as it is. */
@Pipe({ name: 'paymentMethod', pure: false })
export class PaymentMethodPipe implements PipeTransform {
  private readonly i18n = inject(I18nStore);

  transform(method: string): string {
    const known = PAYMENT_METHODS.find(({ value }) => value === method);
    return known ? this.i18n.t(known.label) : method;
  }
}

const ALWAYS_WORKS: readonly PaymentMethod[] = ['cod'];

/** The ways to pay that the shop can take now, for the checkout and for every promise about them. */
@Injectable({ providedIn: 'root' })
export class PaymentMethodStore {
  private readonly pageData = inject(PageData);
  private readonly orders = inject(OrderService);
  private readonly list = rxResource({
    stream: () => this.pageData.handOver('payment-methods', this.orders.paymentMethods()),
  });

  /** Only cash on delivery until the answer is there, and when it cannot be loaded. */
  readonly available = computed<readonly PaymentMethod[]>(() =>
    this.list.hasValue() ? this.list.value() : ALWAYS_WORKS,
  );

  /** Asks again after a failure, or one lost answer would hide the others for the whole visit. */
  retryIfFailed(): void {
    if (this.list.error()) this.list.reload();
  }
}
