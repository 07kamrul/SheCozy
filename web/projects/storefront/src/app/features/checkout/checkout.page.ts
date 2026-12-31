import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { ApiFailure, errorMessage } from '../../core/api';
import { Address, PaymentMethod } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { TakaPipe } from '../../core/format';
import { TPipe } from '../../core/t.pipe';
import { AffiliateRef } from '../../core/affiliate-ref';
import { Analytics } from '../../core/analytics.service';
import { itemsFromCart } from '../../core/analytics-events';
import { Seo } from '../../core/seo';
import { AccountService, OrderService, PlaceOrderInput } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { AreaPickerComponent } from '../../shared/area-picker';
import { IconComponent } from '../../shared/icon';
import { OrderTotalsComponent } from '../../shared/order-totals';
import { QtyStepperComponent } from '../../shared/qty-stepper';
import { EmptyStateComponent } from '../../shared/state-views';
import { AutofillBoxComponent } from './autofill-box';
import {
  CheckoutErrors,
  isSafePaymentUrl,
  localPhone,
  newIdempotencyKey,
  normalizePhone,
  placedOrderUrl,
  validateCheckout,
} from './checkout.logic';
import { OtpBoxComponent } from './otp-box';
import { PaymentOptionsComponent, choiceBox } from './payment-options';
import { parseOrderText } from './smart-autofill';

@Component({
  selector: 'sc-checkout-page',
  imports: [
    AreaPickerComponent,
    AutofillBoxComponent,
    EmptyStateComponent,
    IconComponent,
    OrderTotalsComponent,
    OtpBoxComponent,
    PaymentOptionsComponent,
    QtyStepperComponent,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './checkout.page.html',
})
export class CheckoutPage {
  private readonly auth = inject(AuthStore);
  private readonly orders = inject(OrderService);
  private readonly account = inject(AccountService);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  protected readonly cart = inject(CartStore);
  protected readonly box = choiceBox;
  protected readonly isLoggedIn = this.auth.isLoggedIn;

  protected readonly name = signal(this.auth.user()?.full_name ?? '');
  protected readonly phone = signal(localPhone(this.auth.user()?.phone));
  protected readonly email = signal(this.auth.user()?.email ?? '');
  protected readonly areaId = signal<number | null>(null);
  protected readonly addressLine = signal('');
  protected readonly landmark = signal('');
  protected readonly note = signal('');
  protected readonly method = signal<PaymentMethod>('cod');
  protected readonly savedAddressId = signal<number | null>(null);
  protected readonly couponDraft = signal('');

  protected readonly attempted = signal(false);
  protected readonly placing = signal(false);
  protected readonly otpStep = signal(false);
  protected readonly otpCode = signal('');
  protected readonly otpDebug = signal<string | null>(null);
  private readonly otpToken = signal<string | null>(null);

  protected readonly normalizedPhone = computed(() => normalizePhone(this.phone()));
  protected readonly errors = computed<CheckoutErrors>(() =>
    validateCheckout({
      name: this.name(),
      phone: this.phone(),
      email: this.email(),
      areaId: this.areaId(),
      addressLine: this.addressLine(),
    }),
  );
  protected readonly isValid = computed(() => Object.keys(this.errors()).length === 0);

  protected readonly savedAddresses = rxResource({
    params: () => (this.auth.isLoggedIn() ? true : undefined),
    stream: () => this.account.addresses(),
  });

  protected readonly quote = rxResource({
    params: () => {
      const area = this.areaId();
      const c = this.cart.cart();
      if (!area || !c || c.items.length === 0) return undefined;
      return {
        area,
        method: this.method(),
        phone: this.normalizedPhone(),
        coupon: c.coupon_code,
        subtotal: c.subtotal,
      };
    },
    stream: ({ params }) =>
      this.orders.quote(params.area, params.method, params.phone, params.coupon),
  });

  /**
   * One key for every try on this page. When an answer gets lost, trying again must not order twice, not even
   * with a corrected address: the server then names the order it already has.
   */
  private readonly idempotencyKey = newIdempotencyKey();

  constructor() {
    inject(Seo).set('Checkout');
    const analytics = inject(Analytics);
    let checkoutTracked = false;
    effect(() => {
      const c = this.cart.cart();
      if (checkoutTracked || !c || c.items.length === 0) return;
      checkoutTracked = true;
      untracked(() =>
        analytics.track({
          type: 'begin_checkout',
          items: itemsFromCart(c),
          value: Number(c.subtotal) || 0,
        }),
      );
    });
    // Prefill from the default saved address once it arrives.
    let prefilled = false;
    effect(() => {
      const list = this.savedAddresses.hasValue() ? this.savedAddresses.value() : [];
      if (prefilled || list.length === 0) return;
      prefilled = true;
      this.useAddress(list.find((a) => a.is_default) ?? list[0]);
    });
  }

  protected useAddress(a: Address): void {
    this.savedAddressId.set(a.id);
    this.name.set(a.recipient_name);
    this.phone.set(localPhone(a.phone));
    this.areaId.set(a.area_id);
    this.addressLine.set(a.address_line);
    this.landmark.set(a.landmark ?? '');
  }

  protected useNewAddress(): void {
    this.savedAddressId.set(null);
    this.areaId.set(null);
    this.addressLine.set('');
    this.landmark.set('');
  }

  protected applyAutofill(raw: string): void {
    const parsed = parseOrderText(raw);
    if (parsed.name) this.name.set(parsed.name);
    if (parsed.phone) this.phone.set(parsed.phone);
    if (parsed.address) {
      // The area and landmark of a saved address do not belong to the pasted one.
      if (this.savedAddressId() !== null) this.useNewAddress();
      this.addressLine.set(parsed.address);
    }
    if (parsed.name || parsed.phone || parsed.address) {
      this.toasts.success('Address details auto-filled!');
    }
  }

  protected async applyCoupon(): Promise<void> {
    const code = this.couponDraft().trim().toUpperCase();
    if (!code) return;
    const ok = await this.cart.applyCoupon(code);
    if (ok) this.couponDraft.set('');
  }

  protected removeCoupon(): void {
    void this.cart.removeCoupon();
  }

  protected async placeOrder(): Promise<void> {
    this.attempted.set(true);
    if (!this.isValid()) {
      this.toasts.error('Please fix the highlighted fields.');
      return;
    }
    const q = this.quote.hasValue() ? this.quote.value() : null;
    if (q?.requires_otp && !this.otpToken()) {
      await this.sendOtp();
      return;
    }
    await this.submit();
  }

  protected async sendOtp(): Promise<void> {
    const phone = this.normalizedPhone();
    if (!phone) return;
    try {
      const res = await firstValueFrom(this.auth.requestOtp(phone, 'checkout'));
      this.otpDebug.set(res.debug_code);
      this.otpStep.set(true);
      this.toasts.success('We sent a verification code to your phone.');
    } catch (err) {
      this.toasts.error(errorMessage(err));
    }
  }

  protected async verifyOtpAndPlace(): Promise<void> {
    const phone = this.normalizedPhone();
    const code = this.otpCode().trim();
    if (!phone || !/^\d{4,8}$/.test(code)) {
      this.toasts.error('Enter the code we sent by SMS.');
      return;
    }
    try {
      const res = await firstValueFrom(this.auth.verifyCheckout(phone, code));
      this.otpToken.set(res.otp_token);
      this.otpStep.set(false);
      await this.submit();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    }
  }

  private buildInput(): PlaceOrderInput {
    return {
      customer: {
        name: this.name().trim(),
        phone: this.normalizedPhone()!,
        email: this.email().trim() || null,
      },
      address: {
        area_id: this.areaId()!,
        address_line: this.addressLine().trim(),
        landmark: this.landmark().trim() || null,
      },
      payment_method: this.method(),
      note: this.note().trim() || null,
      coupon_code: this.cart.cart()?.coupon_code ?? null,
      otp_token: this.otpToken(),
      affiliate_code: this.affiliateRef.code(),
    };
  }

  private readonly affiliateRef = inject(AffiliateRef);

  private async submit(): Promise<void> {
    if (this.placing()) return;
    this.placing.set(true);
    try {
      const result = await firstValueFrom(
        this.orders.place(this.buildInput(), this.idempotencyKey),
      );
      this.cart.reset();
      const action = result.payment_action;
      if (action?.type === 'redirect' && isSafePaymentUrl(action.url)) {
        window.location.assign(action.url);
        return;
      }
      await this.router.navigate(['/order', result.order.code, 'success'], {
        state: { order: result.order },
      });
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'OTP_REQUIRED') {
        this.otpToken.set(null);
        await this.sendOtp();
      } else {
        this.toasts.error(errorMessage(err));
        const placedUrl = placedOrderUrl(err, this.method());
        if (!placedUrl) return;
        this.cart.reset();
        await this.router.navigateByUrl(placedUrl);
      }
    } finally {
      this.placing.set(false);
    }
  }
}
