import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ApiFailure, errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { isSafePaymentUrl, normalizePhone } from './checkout.logic';
import { OtpBoxComponent } from './otp-box';

const OTP_PATTERN = /^\d{4,8}$/;
const ORDER_CODE_PATTERN = /^SC\d{6,}$/;

@Component({
  selector: 'sc-payment-result-page',
  imports: [OtpBoxComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-xl py-10 sm:py-16">
      <section class="rounded-card border border-error bg-error-soft p-6 text-center sm:p-8">
        <span
          class="mx-auto flex size-10 items-center justify-center rounded-full border-3 border-error text-xl font-bold text-error"
          aria-hidden="true"
          >!</span
        >
        <h1 class="page-title mt-4">
          {{
            status() === 'unknown'
              ? "We couldn't confirm your payment"
              : 'Payment was not completed'
          }}
        </h1>
        <p class="mt-3">
          @if (validCode()) {
            Your order <b>{{ code() }}</b> is saved. You can try paying again or switch to cash on
            delivery.
          } @else {
            No money was taken. If you were charged, please contact us with your bKash/transaction
            ID.
          }
        </p>

        @if (validCode()) {
          <form class="mt-5 space-y-4 text-left" (submit)="$event.preventDefault()">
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
            <div class="grid gap-3 sm:grid-cols-2">
              <button type="button" class="btn-primary" [disabled]="busy()" (click)="retry()">
                Try payment again
              </button>
              <button type="button" class="btn-outline" [disabled]="busy()" (click)="switchToCod()">
                Pay on delivery
              </button>
            </div>
            @if (otpStep()) {
              <sc-otp-box
                [(code)]="otpCode"
                [debugCode]="otpDebug()"
                [busy]="busy()"
                (confirmed)="verifyAndSwitch()"
                (resend)="resendCode()"
              />
            }
          </form>
        }
        <div class="mt-5 flex flex-wrap justify-center gap-3">
          <a
            routerLink="/track-order"
            [queryParams]="validCode() ? { code: code() } : {}"
            class="btn-quiet"
            >Track order</a
          >
          <a routerLink="/contact" class="btn-quiet">Contact support</a>
        </div>
      </section>
    </div>
  `,
})
export class PaymentResultPage {
  private readonly orders = inject(OrderService);
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  readonly code = input<string | undefined>();
  readonly status = input<string | undefined>();

  protected readonly phone = signal('');
  protected readonly busy = signal(false);
  protected readonly otpStep = signal(false);
  protected readonly otpCode = signal('');
  protected readonly otpDebug = signal<string | null>(null);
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
    await this.run(() => this.payWithCash(phone, null));
  }

  /** Checks the code that was typed in, then changes to cash. */
  protected async verifyAndSwitch(): Promise<void> {
    const phone = this.requirePhone();
    if (!phone) return;
    const code = this.otpCode().trim();
    if (!OTP_PATTERN.test(code)) {
      this.toasts.error('Enter the code we sent by SMS.');
      return;
    }
    await this.run(async () => {
      const proof = await firstValueFrom(this.auth.verifyCheckout(phone, code));
      await this.payWithCash(phone, proof.otp_token);
    });
  }

  protected async resendCode(): Promise<void> {
    const phone = this.requirePhone();
    if (phone) await this.run(() => this.sendCode(phone));
  }

  private async payWithCash(phone: string, otpToken: string | null): Promise<void> {
    try {
      await firstValueFrom(this.orders.switchToCod(this.code()!, phone, otpToken));
    } catch (err) {
      if (!(err instanceof ApiFailure) || err.code !== 'OTP_REQUIRED') throw err;
      await this.sendCode(phone);
      return;
    }
    this.toasts.success('Switched to cash on delivery.');
    await this.router.navigate(['/order', this.code(), 'success']);
  }

  private async sendCode(phone: string): Promise<void> {
    const sent = await firstValueFrom(this.auth.requestOtp(phone, 'checkout'));
    this.otpDebug.set(sent.debug_code);
    this.otpStep.set(true);
    this.toasts.success('We sent a verification code to your phone.');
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
