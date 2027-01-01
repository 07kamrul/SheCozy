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
import { RouterLink } from '@angular/router';

import { AffiliateRef } from '../../core/affiliate-ref';
import { Analytics } from '../../core/analytics.service';
import { itemsFromCart } from '../../core/analytics-events';
import { Address, Area, CartLine, PaymentMethod } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { DeliveryStore } from '../../core/delivery.store';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { AccountService, LocationService, OrderService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { AreaPickerComponent } from '../../shared/area-picker';
import { IconComponent } from '../../shared/icon';
import { EmptyStateComponent } from '../../shared/state-views';
import { AutofillBoxComponent } from './autofill-box';
import { CheckoutErrors, localPhone, normalizePhone, validateCheckout } from './checkout.logic';
import { OrderDraft, OrderPlacement } from './order-placement';
import { OtpBoxComponent } from './otp-box';
import { PaymentOptionsComponent, choiceBox } from './payment-options';
import { findQuickAreas } from './quick-order';
import { parseOrderText } from './smart-autofill';

const SHIPPING_ZONES = [
  { zone: 'outside_dhaka', labelEn: 'Outside Dhaka Delivery', labelBn: 'ঢাকা সিটির বাইরে ডেলিভারি' },
  { zone: 'inside_dhaka', labelEn: 'Inside Dhaka Delivery', labelBn: 'ঢাকা সিটির ভিতরে ডেলিভারি' },
] as const;

@Component({
  selector: 'sc-checkout-page',
  imports: [
    AreaPickerComponent,
    AutofillBoxComponent,
    EmptyStateComponent,
    IconComponent,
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
  protected readonly shippingZones = SHIPPING_ZONES;

  protected readonly name = signal(this.auth.user()?.full_name ?? '');
  protected readonly phone = signal(localPhone(this.auth.user()?.phone));
  protected readonly email = signal(this.auth.user()?.email ?? '');
  protected readonly zone = signal<string>('outside_dhaka');
  protected readonly areaId = signal<number | null>(null);
  protected readonly showAreaPicker = signal(false);
  protected readonly addressLine = signal('');
  protected readonly landmark = signal('');
  protected readonly note = signal('');
  protected readonly method = signal<PaymentMethod>('cod');
  protected readonly savedAddressId = signal<number | null>(null);
  protected readonly couponDraft = signal('');
  private readonly quickAreas = signal<Readonly<Record<string, number | null>>>({});

  protected readonly attempted = signal(false);

  protected readonly effectiveAreaId = computed(() =>
    this.showAreaPicker()
      ? this.areaId()
      : (this.areaId() ?? this.quickAreas()[this.zone()] ?? null),
  );
  protected readonly normalizedPhone = computed(() => normalizePhone(this.phone()));
  protected readonly errors = computed<CheckoutErrors>(() =>
    validateCheckout({
      name: this.name(),
      phone: this.phone(),
      email: this.email(),
      areaId: this.effectiveAreaId(),
      addressLine: this.addressLine(),
    }),
  );

  protected readonly savedAddresses = rxResource({
    params: () => (this.auth.isLoggedIn() ? true : undefined),
    stream: () => this.account.addresses(),
  });

  protected readonly quote = rxResource({
    params: () => {
      const area = this.effectiveAreaId();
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
    inject(Seo).set('Checkout');
    void findQuickAreas(this.locations).then((areas) => this.quickAreas.set(areas));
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

  protected selectZone(zone: string): void {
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

  protected sizesFor(line: CartLine): string[] {
    const seen = new Set<string>();
    for (const v of line.sibling_variants ?? []) {
      if (v.size) seen.add(v.size);
    }
    return [...seen];
  }

  protected colorsFor(line: CartLine): string[] {
    const seen = new Set<string>();
    for (const v of line.sibling_variants ?? []) {
      if (v.color) seen.add(v.color);
    }
    return [...seen];
  }

  protected currentSize(line: CartLine): string {
    return line.sibling_variants?.find((v) => v.id === line.variant_id)?.size ?? '';
  }

  protected currentColor(line: CartLine): string {
    return line.sibling_variants?.find((v) => v.id === line.variant_id)?.color ?? '';
  }

  protected changeSize(line: CartLine, size: string): void {
    const siblings = line.sibling_variants ?? [];
    const curColor = this.currentColor(line);
    const match =
      siblings.find((v) => v.size === size && v.color === curColor && v.in_stock) ??
      siblings.find((v) => v.size === size && v.in_stock) ??
      siblings.find((v) => v.size === size);
    if (match && match.id !== line.variant_id) void this.cart.setVariant(line.id, match.id);
  }

  protected changeColor(line: CartLine, color: string): void {
    const siblings = line.sibling_variants ?? [];
    const curSize = this.currentSize(line);
    const match =
      siblings.find((v) => v.color === color && v.size === curSize && v.in_stock) ??
      siblings.find((v) => v.color === color && v.in_stock) ??
      siblings.find((v) => v.color === color);
    if (match && match.id !== line.variant_id) void this.cart.setVariant(line.id, match.id);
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
    this.showAreaPicker.set(true);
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
    if (hasErrors) this.toasts.error('Please fix the highlighted fields.');
    return !hasErrors;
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
        area_id: this.effectiveAreaId()!,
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
