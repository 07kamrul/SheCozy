import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { AffiliateRef } from '../../core/affiliate-ref';
import { Analytics } from '../../core/analytics.service';
import { itemsFromCart } from '../../core/analytics-events';
import { Address, Area, CartLine, PaymentMethod } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { DeliveryStore } from '../../core/delivery.store';
import { NamedPipe, NumPipe, TakaPipe } from '../../core/format';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { PageContext } from '../../core/page-context';
import { Seo } from '../../core/seo';
import { AccountService, LocationService, OrderService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { ADDRESS_KINDS } from '../../shared/address-kinds';
import { AreaPickerComponent } from '../../shared/area-picker';
import { IconComponent } from '../../shared/icon';
import { EmptyStateComponent } from '../../shared/state-views';
import { afterDiscount } from '../cart/cart.logic';
import { AutofillBoxComponent } from './autofill-box';
import { CheckoutErrors, localPhone, normalizePhone, validateCheckout } from './checkout.logic';
import { CHECKOUT_TEXT, SHIPPING_ZONES } from './checkout.text';
import { OptionKind, alsoChanged, currentOption, optionsOf, swapTarget } from './line-options';
import { OrderDraft, OrderPlacement } from './order-placement';
import { OtpBoxComponent } from './otp-box';
import { PaymentOptionsComponent, choiceBox } from './payment-options';
import { findQuickAreas } from './quick-order';
import { parseOrderText } from './smart-autofill';

@Component({
  selector: 'sc-checkout-page',
  imports: [
    AreaPickerComponent,
    AutofillBoxComponent,
    EmptyStateComponent,
    IconComponent,
    NamedPipe,
    NumPipe,
    OtpBoxComponent,
    PaymentOptionsComponent,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  providers: [OrderPlacement],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './checkout.page.html',
})
export class CheckoutPage {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthStore);
  private readonly orders = inject(OrderService);
  private readonly account = inject(AccountService);
  private readonly locations = inject(LocationService);
  private readonly delivery = inject(DeliveryStore);
  private readonly affiliateRef = inject(AffiliateRef);
  private readonly toasts = inject(Toasts);
  protected readonly i18n = inject(I18nStore);
  protected readonly cart = inject(CartStore);
  protected readonly placement = inject(OrderPlacement);
  protected readonly box = choiceBox;
  protected readonly isLoggedIn = this.auth.isLoggedIn;
  protected readonly text = CHECKOUT_TEXT;
  protected readonly shippingZones = SHIPPING_ZONES;
  protected readonly addressKinds = ADDRESS_KINDS;

  protected readonly name = signal(this.auth.user()?.full_name ?? '');
  protected readonly phone = signal(localPhone(this.auth.user()?.phone));
  protected readonly email = signal(this.auth.user()?.email ?? '');
  protected readonly zone = signal<string>('outside_dhaka');
  /** The area the shopper chose. An order is only ever sent to this one. */
  protected readonly areaId = signal<number | null>(null);
  protected readonly addressLine = signal('');
  protected readonly landmark = signal('');
  protected readonly note = signal('');
  protected readonly method = signal<PaymentMethod>('cod');
  protected readonly savedAddressId = signal<number | null>(null);
  protected readonly couponDraft = signal('');
  /** An area of each zone: enough for the delivery charge until the exact one is chosen. */
  private readonly quickAreas = signal<Readonly<Record<string, number | null>>>({});

  protected readonly attempted = signal(false);
  protected readonly confirmLabel = computed(() =>
    this.i18n.t(this.placement.busy() ? CHECKOUT_TEXT.placing : 'oneClick.confirmOrder'),
  );

  /** The total once the server has priced the order; until then what the bag comes to. */
  protected readonly barAmount = computed(() => {
    if (this.quote.hasValue()) return this.quote.value().grand_total;
    const c = this.cart.cart();
    return c ? afterDiscount(c.subtotal, c.discount) : '0.00';
  });

  protected readonly optionsOf = optionsOf;
  protected readonly currentOption = currentOption;

  protected readonly normalizedPhone = computed(() => normalizePhone(this.phone()));
  protected readonly errors = computed<CheckoutErrors>(() =>
    validateCheckout(
      {
        name: this.name(),
        phone: this.phone(),
        email: this.email(),
        areaId: this.areaId(),
        addressLine: this.addressLine(),
      },
      (en, bn) => this.i18n.pick(en, bn),
    ),
  );

  protected readonly savedAddresses = rxResource({
    params: () => (this.auth.isLoggedIn() ? true : undefined),
    stream: () => this.account.addresses(),
  });

  protected readonly quote = rxResource({
    params: () => {
      const area = this.areaId() ?? this.quickAreas()[this.zone()];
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

  constructor() {
    const page = inject(PageContext);
    // The floating chat button moves up while the bar is there.
    effect(() => page.stickyBarVisible.set((this.cart.cart()?.items.length ?? 0) > 0));
    inject(DestroyRef).onDestroy(() => page.stickyBarVisible.set(false));
    inject(Seo).set(messageOf('checkout.title'));
    // The code box can be far below the button that asked for it, e.g. the one in the bar of phones.
    afterRenderEffect(() => {
      if (!this.placement.otpStep()) return;
      const field = this.host.nativeElement.querySelector<HTMLInputElement>('sc-otp-box input');
      field?.scrollIntoView?.({ block: 'center' });
      field?.focus({ preventScroll: true });
    });
    void this.loadQuickAreas();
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
    // A saved address only has its area, so the quote tells which shipping method that is.
    effect(() => {
      if (this.savedAddressId() === null || !this.quote.hasValue()) return;
      const { zone: name } = this.quote.value();
      const zone = this.delivery.zones().find((z) => z.name === name);
      if (zone) this.zone.set(zone.code);
    });
  }

  private async loadQuickAreas(): Promise<void> {
    try {
      this.quickAreas.set(await findQuickAreas(this.locations));
    } catch {
      // Then the charge comes with the chosen area. Its lists say when they cannot be loaded.
    }
  }

  /** An area of another zone would contradict the shipping method, so it has to be chosen again. */
  protected selectZone(zone: string): void {
    if (zone === this.zone()) return;
    this.zone.set(zone);
    this.savedAddressId.set(null);
    this.areaId.set(null);
  }

  protected useZoneOf(area: Area): void {
    const zone = this.delivery.zones().find(({ id }) => id === area.shipping_zone_id);
    if (zone) this.zone.set(zone.code);
  }

  protected feeOf(zone: string): string {
    return (
      this.delivery.zones().find((z) => z.code === zone)?.base_fee ??
      (zone === 'inside_dhaka' ? '70' : '120')
    );
  }

  protected async changeOption(
    line: CartLine,
    kind: OptionKind,
    list: HTMLSelectElement,
  ): Promise<void> {
    const target = swapTarget(line, kind, list.value);
    const swapped =
      !!target && target.id !== line.variant_id && (await this.cart.setVariant(line.id, target.id));
    if (!target || !swapped) {
      list.value = currentOption(line, kind); // the bag still has the old one
      return;
    }
    const other = alsoChanged(line, kind, target);
    if (other) {
      const option = this.i18n.pick(target.label, target.label_bn);
      const words = { option, other: this.i18n.t(other) };
      this.toasts.info(this.i18n.t(CHECKOUT_TEXT.optionChanged, words));
    }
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
      this.toasts.success(CHECKOUT_TEXT.addressFilled);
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

  protected showSummary(): void {
    const summary = this.host.nativeElement.querySelector<HTMLElement>('#order-summary');
    summary?.scrollIntoView?.();
    summary?.focus({ preventScroll: true });
  }

  protected async placeOrder(): Promise<void> {
    if (!this.isComplete()) return;
    const needsCode = this.quote.hasValue() && this.quote.value().requires_otp;
    await this.placement.confirm(this.draft(), needsCode);
  }

  protected async verifyCodeAndPlace(): Promise<void> {
    if (this.isComplete()) await this.placement.verifyAndPlace(this.draft());
  }

  protected resendCode(): void {
    const phone = this.normalizedPhone();
    if (phone) void this.placement.resendCode(phone);
  }

  /** Says so when something is missing or wrong. */
  private isComplete(): boolean {
    this.attempted.set(true);
    const hasErrors = Object.keys(this.errors()).length > 0;
    if (hasErrors) {
      this.toasts.error(CHECKOUT_TEXT.fixFields);
      this.showFirstError();
    }
    return !hasErrors;
  }

  /** Brings the first wrong field into view, once its message is on the page. */
  private showFirstError(): void {
    afterNextRender(
      () => {
        const message = this.host.nativeElement.querySelector<HTMLElement>('.field-error');
        const fields = message
          ?.closest('label, sc-area-picker')
          ?.querySelectorAll<HTMLInputElement>('input, textarea, select');
        // The area has three lists: go to the first one that is still empty.
        const field = fields && (Array.from(fields).find((f) => !f.value) ?? fields[0]);
        (field ?? message)?.scrollIntoView?.({ block: 'center' });
        field?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** Only for a complete order. */
  private draft(): OrderDraft {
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
      affiliate_code: this.affiliateRef.code(),
    };
  }
}
