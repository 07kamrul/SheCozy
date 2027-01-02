import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ApiFailure, errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { OrderService, PlaceOrderInput } from '../../core/services';
import { Toasts } from '../../core/toasts';
import {
  isSafePaymentUrl,
  newIdempotencyKey,
  normalizeCode,
  placedOrderIn,
  placedOrderPage,
} from './checkout.logic';
import { CHECKOUT_TEXT } from './checkout.text';

/** What the shopper filled in. Without `items` the order takes what is in the bag. */
export type OrderDraft = Omit<PlaceOrderInput, 'otp_token'>;

/** Opens the page of a payment service. A token, because a browser under test cannot leave its page. */
export const LEAVE_SHOP = new InjectionToken<(url: string) => void>('LEAVE_SHOP', {
  providedIn: 'root',
  factory: () => (url) => window.location.assign(url),
});

const CODE_PATTERN = /^\d{4,8}$/;

/**
 * Places the order of a checkout page, with the code by SMS that a large cash order needs, and opens the page
 * that comes next. Provided by each checkout page for itself, so that every page starts with a key of its own.
 */
@Injectable()
export class OrderPlacement {
  private readonly orders = inject(OrderService);
  private readonly auth = inject(AuthStore);
  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly leaveShop = inject(LEAVE_SHOP);

  private readonly _busy = signal(false);
  /** A code or an order is on its way. Until its answer is there, another tap does nothing. */
  readonly busy = this._busy.asReadonly();
  readonly otpStep = signal(false);
  readonly otpCode = signal('');
  readonly otpDebug = signal<string | null>(null);
  private otpToken: string | null = null;

  /**
   * One key for every try on this page. When an answer gets lost, trying again must not order twice, not even
   * with a corrected address: the server then names the order it already has.
   */
  private idempotencyKey = newIdempotencyKey();

  /** Places the order, or sends the code first when it needs one. */
  confirm(draft: OrderDraft, needsCode: boolean): Promise<void> {
    return this.run(() =>
      needsCode && !this.otpToken ? this.sendCode(draft.customer.phone) : this.place(draft),
    );
  }

  resendCode(phone: string): Promise<void> {
    return this.run(() => this.sendCode(phone));
  }

  /** Checks the code that was typed in, then places the order. */
  async verifyAndPlace(draft: OrderDraft): Promise<void> {
    const code = normalizeCode(this.otpCode());
    if (!CODE_PATTERN.test(code)) {
      this.toasts.error(CHECKOUT_TEXT.needsCode);
      return;
    }
    await this.run(async () => {
      const proof = await firstValueFrom(this.auth.verifyCheckout(draft.customer.phone, code));
      this.otpToken = proof.otp_token;
      this.otpStep.set(false);
      await this.place(draft);
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this._busy()) return;
    this._busy.set(true);
    try {
      await action();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this._busy.set(false);
    }
  }

  private async sendCode(phone: string): Promise<void> {
    const sent = await firstValueFrom(this.auth.requestOtp(phone, 'checkout'));
    this.otpDebug.set(sent.debug_code);
    this.otpStep.set(true);
    this.toasts.success(CHECKOUT_TEXT.codeSent);
  }

  private async place(draft: OrderDraft): Promise<void> {
    try {
      const input = { ...draft, otp_token: this.otpToken };
      const { order, payment_action } = await firstValueFrom(
        this.orders.place(input, this.idempotencyKey),
      );
      if (!draft.items) this.cart.reset();
      if (payment_action && isSafePaymentUrl(payment_action.url)) {
        this.leaveShop(payment_action.url);
        return;
      }
      await this.router.navigateByUrl(placedOrderPage(order), { state: { order } });
    } catch (err) {
      if (!(err instanceof ApiFailure)) throw err;
      await this.goOnAfter(err, draft);
    }
  }

  private async goOnAfter(refusal: ApiFailure, draft: OrderDraft): Promise<void> {
    if (refusal.code === 'OTP_REQUIRED') {
      this.otpToken = null;
      await this.sendCode(draft.customer.phone);
      return;
    }
    this.toasts.error(errorMessage(refusal));
    const saved = placedOrderIn(refusal);
    if (!saved) return;
    if (saved.status === 'cancelled') {
      this.idempotencyKey = newIdempotencyKey();
      // That order had emptied the bag. Something else may have been put into it since.
      if (!draft.items) await this.cart.load();
      return;
    }
    if (!draft.items) this.cart.reset();
    await this.router.navigateByUrl(placedOrderPage(saved));
  }
}
