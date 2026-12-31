import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { AffiliateRef } from '../../core/affiliate-ref';
import { ApiFailure, errorMessage } from '../../core/api';
import { Area, PaymentMethod } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { DeliveryStore } from '../../core/delivery.store';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { LocationService, OrderService, PlaceOrderInput } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { AreaPickerComponent } from '../../shared/area-picker';
import { IconComponent } from '../../shared/icon';
import { OrderTotalsComponent } from '../../shared/order-totals';
import { QtyStepperComponent } from '../../shared/qty-stepper';
import { AutofillBoxComponent } from './autofill-box';
import {
  isSafePaymentUrl,
  localPhone,
  newIdempotencyKey,
  normalizePhone,
  placedOrderUrl,
  validateCheckout,
} from './checkout.logic';
import { OtpBoxComponent } from './otp-box';
import { PaymentOptionsComponent, choiceBox } from './payment-options';
import { FoundProduct, ProductFinderComponent } from './product-finder';
import { QuickOrderItem, findQuickAreas, withQty, withVariant } from './quick-order';
import { parseOrderText } from './smart-autofill';

const ZONES = [
  { zone: 'inside_dhaka', label: 'zone.inside_dhaka' },
  { zone: 'outside_dhaka', label: 'zone.outside_dhaka' },
] as const;

/** Order on one page: find products by name or photo, paste the address, confirm. */
@Component({
  selector: 'sc-one-click-order-page',
  imports: [
    AreaPickerComponent,
    AutofillBoxComponent,
    IconComponent,
    OrderTotalsComponent,
    OtpBoxComponent,
    PaymentOptionsComponent,
    ProductFinderComponent,
    QtyStepperComponent,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './one-click-order.page.html',
})
export class OneClickOrderPage {
  private readonly locations = inject(LocationService);
  private readonly delivery = inject(DeliveryStore);
  private readonly orders = inject(OrderService);
  private readonly auth = inject(AuthStore);
  private readonly affiliateRef = inject(AffiliateRef);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly i18n = inject(I18nStore);

  protected readonly zones = ZONES;
  protected readonly box = choiceBox;
  protected readonly items = signal<QuickOrderItem[]>([]);
  protected readonly subtotal = computed(() =>
    this.items().reduce((sum, item) => sum + item.unitPrice * item.qty, 0),
  );

  protected readonly name = signal(this.auth.user()?.full_name ?? '');
  protected readonly phone = signal(localPhone(this.auth.user()?.phone));
  protected readonly addressLine = signal('');
  protected readonly note = signal('');
  /** Code of the delivery zone: the shipping method that was picked, or the one of the chosen area. */
  protected readonly zone = signal<string>('inside_dhaka');
  /** The area the shopper chose. An order is only ever sent to this one. */
  protected readonly areaId = signal<number | null>(null);
  protected readonly method = signal<PaymentMethod>('cod');
  protected readonly couponDraft = signal('');
  protected readonly appliedCoupon = signal<string | null>(null);

  protected readonly attempted = signal(false);
  protected readonly placing = signal(false);
  protected readonly otpStep = signal(false);
  protected readonly otpCode = signal('');
  protected readonly otpDebug = signal<string | null>(null);
  private readonly otpToken = signal<string | null>(null);

  /** An area of each zone: enough for the delivery charge until the exact one is chosen. */
  private readonly quickAreas = signal<Readonly<Record<string, number | null>>>({});

  protected readonly normalizedPhone = computed(() => normalizePhone(this.phone()));
  protected readonly errors = computed(() =>
    validateCheckout({
      name: this.name(),
      phone: this.phone(),
      email: '',
      areaId: this.areaId(),
      addressLine: this.addressLine(),
    }),
  );

  protected readonly quote = rxResource({
    params: () => {
      const area = this.areaId() ?? this.quickAreas()[this.zone()];
      const lines = this.items();
      if (!area || lines.length === 0) return undefined;
      return {
        area,
        method: this.method(),
        phone: this.normalizedPhone(),
        coupon: this.appliedCoupon(),
        items: lines.map((l) => ({ variant_id: l.variantId, qty: l.qty })),
      };
    },
    stream: ({ params }) =>
      this.orders.quote(params.area, params.method, params.phone, params.coupon, params.items),
  });

  /**
   * One key for every try on this page. When an answer gets lost, trying again must not order twice, not even
   * with a corrected address: the server then names the order it already has.
   */
  private readonly idempotencyKey = newIdempotencyKey();

  constructor() {
    inject(Seo).set(
      '1-Click Order',
      'Upload a photo or paste your WhatsApp/Messenger address to order in 1 click.',
    );

    void this.loadQuickAreas();
  }

  private async loadQuickAreas(): Promise<void> {
    try {
      this.quickAreas.set(await findQuickAreas(this.locations));
    } catch {
      // Then the charge comes with the chosen area. Its lists say when they cannot be loaded.
    }
  }

  protected feeOf(zone: string): string | null {
    return this.delivery.zones().find((z) => z.code === zone)?.base_fee ?? null;
  }

  protected add({ product, variantId }: FoundProduct): void {
    const name = this.i18n.pick(product.name_en, product.name_bn);
    this.items.update((list) => withVariant(list, product, variantId, name));
    this.toasts.success('Added to order list.');
  }

  protected setQty(variantId: number, qty: number): void {
    this.items.update((list) => withQty(list, variantId, qty));
  }

  protected remove(variantId: number): void {
    this.items.update((list) => list.filter((item) => item.variantId !== variantId));
  }

  protected applyAutofill(raw: string): void {
    const parsed = parseOrderText(raw);
    if (parsed.name) this.name.set(parsed.name);
    if (parsed.phone) this.phone.set(parsed.phone);
    if (parsed.address) this.addressLine.set(parsed.address);
    if (parsed.zoneHint) this.selectZone(parsed.zoneHint);
    if (parsed.name || parsed.phone || parsed.address) {
      this.toasts.success('Billing details auto-filled!');
    }
  }

  /** An area of another zone would contradict the shipping method, so it has to be chosen again. */
  protected selectZone(zone: string): void {
    if (zone !== this.zone()) this.areaId.set(null);
    this.zone.set(zone);
  }

  protected useZoneOf(area: Area): void {
    const zone = this.delivery.zones().find(({ id }) => id === area.shipping_zone_id);
    if (zone) this.zone.set(zone.code);
  }

  protected applyCoupon(): void {
    const code = this.couponDraft().trim().toUpperCase();
    if (!code) return;
    this.appliedCoupon.set(code);
  }

  protected clearCoupon(): void {
    this.appliedCoupon.set(null);
    this.couponDraft.set('');
  }

  protected async submitOrder(): Promise<void> {
    this.attempted.set(true);
    if (this.items().length === 0) {
      this.toasts.error('Please select at least one product.');
      return;
    }
    if (Object.keys(this.errors()).length > 0) {
      this.toasts.error('Please fill in your name, mobile number, address and delivery area.');
      return;
    }
    const q = this.quote.hasValue() ? this.quote.value() : null;
    if (q?.requires_otp && !this.otpToken()) {
      await this.sendOtp();
      return;
    }
    await this.place();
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
      this.toasts.error('Enter the verification code sent by SMS.');
      return;
    }
    try {
      const res = await firstValueFrom(this.auth.verifyCheckout(phone, code));
      this.otpToken.set(res.otp_token);
      this.otpStep.set(false);
      await this.place();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    }
  }

  private async place(): Promise<void> {
    if (this.placing()) return;
    this.placing.set(true);
    try {
      const payload: PlaceOrderInput = {
        customer: {
          name: this.name().trim(),
          phone: this.normalizedPhone()!,
          email: null,
        },
        address: {
          area_id: this.areaId()!,
          address_line: this.addressLine().trim(),
          landmark: null,
        },
        payment_method: this.method(),
        note: this.note().trim() || null,
        coupon_code: this.appliedCoupon(),
        otp_token: this.otpToken(),
        affiliate_code: this.affiliateRef.code(),
        items: this.items().map((i) => ({ variant_id: i.variantId, qty: i.qty })),
      };
      const result = await firstValueFrom(this.orders.place(payload, this.idempotencyKey));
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
        await this.router.navigateByUrl(placedUrl);
      }
    } finally {
      this.placing.set(false);
    }
  }
}
