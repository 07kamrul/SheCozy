import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { isSafePaymentUrl, normalizePhone } from './checkout.logic';

const ORDER_CODE_PATTERN = /^SC\d{6,}$/;

@Component({
  selector: 'sc-payment-result-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-xl py-10">
      <div class="card p-6 text-center">
        <div
          class="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-3xl"
          aria-hidden="true"
        >
          !
        </div>
        <h1 class="text-xl font-bold">
          {{
            status() === 'unknown'
              ? "We couldn't confirm your payment"
              : 'Payment was not completed'
          }}
        </h1>
        <p class="mt-2 text-sm text-muted">
          @if (validCode()) {
            Your order <b class="text-ink">{{ code() }}</b> is saved. You can try paying again or
            switch to cash on delivery.
          } @else {
            No money was taken. If you were charged, please contact us with your bKash/transaction
            ID.
          }
        </p>

        @if (validCode()) {
          <form class="mt-5 space-y-3 text-left" (submit)="$event.preventDefault()">
            <label class="block">
              <span class="label">Mobile number used for the order</span>
              <input
                class="input"
                type="tel"
                inputmode="tel"
                placeholder="01XXXXXXXXX"
                [value]="phone()"
                (input)="phone.set($any($event.target).value)"
              />
            </label>
            <div class="grid grid-cols-2 gap-3">
              <button type="button" class="btn-primary" [disabled]="busy()" (click)="retry()">
                Try payment again
              </button>
              <button type="button" class="btn-outline" [disabled]="busy()" (click)="switchToCod()">
                Pay on delivery
              </button>
            </div>
          </form>
        }
        <div class="mt-6 flex justify-center gap-4 text-sm font-semibold">
          <a
            routerLink="/track-order"
            [queryParams]="validCode() ? { code: code() } : {}"
            class="text-brand-600 underline"
            >Track order</a
          >
          <a routerLink="/page/contact-us" class="text-brand-600 underline">Contact support</a>
        </div>
      </div>
    </div>
  `,
})
export class PaymentResultPage {
  private readonly orders = inject(OrderService);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  readonly code = input<string | undefined>();
  readonly status = input<string | undefined>();

  protected readonly phone = signal('');
  protected readonly busy = signal(false);
  protected readonly validCode = computed(() => ORDER_CODE_PATTERN.test(this.code() ?? ''));

  constructor() {
    inject(Seo).set('Payment status');
  }

  protected async retry(): Promise<void> {
    const phone = this.requirePhone();
    if (!phone) return;
    await this.run(async () => {
      const action = await firstValueFrom(this.orders.retryPayment(this.code()!, phone));
      if (!isSafePaymentUrl(action.url)) throw new Error('Unsafe payment URL');
      window.location.assign(action.url);
    });
  }

  protected async switchToCod(): Promise<void> {
    const phone = this.requirePhone();
    if (!phone) return;
    await this.run(async () => {
      await firstValueFrom(this.orders.switchToCod(this.code()!, phone));
      this.toasts.success('Switched to cash on delivery.');
      await this.router.navigate(['/order', this.code(), 'success']);
    });
  }

  private requirePhone(): string | null {
    const phone = normalizePhone(this.phone());
    if (!phone) this.toasts.error('Enter the mobile number you used for this order.');
    return phone;
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
