import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  firstValueFrom,
  of,
  switchMap,
} from 'rxjs';

import { AffiliateRef } from '../../core/affiliate-ref';
import { ApiFailure, errorMessage } from '../../core/api';
import { PaymentMethod, ProductDetail } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import {
  CatalogService,
  LocationService,
  OrderService,
  PlaceOrderInput,
} from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { AreaPickerComponent } from '../../shared/area-picker';
import { IconComponent } from '../../shared/icon';
import { ImageSearchStore, imageSearchError } from '../../shared/image-search/image-search.store';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import {
  Selection,
  initialSelection,
  isValueAvailable,
  matchVariant,
} from '../product/variant-picker';
import {
  PAYMENT_OPTIONS,
  isSafePaymentUrl,
  localPhone,
  newIdempotencyKey,
  normalizePhone,
  validateCheckout,
} from './checkout.logic';
import { parseOrderText } from './smart-autofill';

interface QuickOrderItem {
  variantId: number;
  productSlug: string;
  productName: string;
  variantLabel: string;
  imageUrl: string;
  unitPrice: number;
  maxQty: number;
  qty: number;
}

interface SearchHit {
  slug: string;
  name: string;
  image_url: string | null;
  price: string | null;
}

/**
 * 1-Click Order page (/one-click-order) matching reference feature:
 * 1. Pick products via instant search or photo upload/camera/Ctrl+V AI image search.
 * 2. Smart Auto-Fill billing details from pasted WhatsApp/Messenger text, pick Inside/Outside Dhaka, confirm order.
 */
@Component({
  selector: 'sc-one-click-order-page',
  imports: [AreaPickerComponent, IconComponent, RouterLink, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-4xl py-5 sm:py-8">
      <div class="card p-4 sm:p-6">
        <h1 class="mb-6 text-center text-2xl sm:text-4xl">
          {{ 'oneClick.title' | t }}
        </h1>

        <!-- Step 1: Smart Product Selection -->
        <section aria-labelledby="step1-heading" class="mb-8">
          <h2 id="step1-heading" class="mb-3 text-base font-bold sm:text-lg">
            {{ 'oneClick.step1' | t }}
          </h2>
          <div
            class="rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/40 p-4"
            (paste)="onPaste($event)"
          >
            <p class="mb-3 text-xs font-semibold text-brand-700">{{ 'oneClick.searchHint' | t }}</p>
            <div class="mb-3 flex flex-wrap gap-2">
              <label
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-brand-600"
              >
                <sc-icon name="image-plus" class="size-4" /> {{ 'oneClick.uploadPhoto' | t }}
                <input
                  type="file"
                  accept="image/*"
                  class="sr-only"
                  (change)="onFilePicked($event)"
                />
              </label>
              <label
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-gray-800"
              >
                <sc-icon name="camera" class="size-4" /> {{ 'oneClick.takePhoto' | t }}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  class="sr-only"
                  (change)="onFilePicked($event)"
                />
              </label>
            </div>
            <input
              type="search"
              class="input bg-white"
              [placeholder]="'oneClick.searchPlaceholder' | t"
              [value]="searchQuery()"
              (input)="onSearchInput($any($event.target).value)"
            />

            @if (searching()) {
              <p class="mt-2 text-xs text-muted">{{ 'common.loading' | t }}</p>
            } @else if (searchResults().length) {
              <ul
                class="mt-3 max-h-64 divide-y divide-line overflow-auto rounded-lg border border-line bg-white"
              >
                @for (hit of searchResults(); track hit.slug) {
                  <li>
                    <button
                      type="button"
                      class="flex w-full items-center gap-3 p-2.5 text-left transition hover:bg-brand-50"
                      (click)="pickProduct(hit.slug)"
                    >
                      <img
                        [src]="hit.image_url || placeholder"
                        [alt]="hit.name"
                        class="h-12 w-12 shrink-0 rounded object-cover"
                      />
                      <span class="min-w-0 flex-1 text-sm font-medium">{{ hit.name }}</span>
                      @if (hit.price) {
                        <span class="shrink-0 text-sm font-bold text-brand-600">{{
                          hit.price | taka
                        }}</span>
                      }
                      <span
                        class="rounded-full bg-brand-500 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        + Add
                      </span>
                    </button>
                  </li>
                }
              </ul>
            }

            <!-- Inline Variant Picker for selected product -->
            @if (pickingProduct(); as prod) {
              <div class="mt-4 rounded-lg border border-brand-200 bg-white p-4 shadow-sm">
                <div class="flex items-start justify-between gap-3">
                  <div class="flex gap-3">
                    <img
                      [src]="prod.images[0]?.url || placeholder"
                      [alt]="prod.name_en"
                      class="h-16 w-14 rounded object-cover"
                    />
                    <div>
                      <h3 class="text-sm font-bold">{{ i18n.pick(prod.name_en, prod.name_bn) }}</h3>
                      <p class="text-sm font-bold text-brand-600">
                        {{ pickedVariant()?.price ?? prod.price_min | taka }}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="text-xl leading-none text-muted hover:text-ink"
                    aria-label="Cancel selection"
                    (click)="pickingProduct.set(null)"
                  >
                    ×
                  </button>
                </div>

                @for (attr of prod.attributes; track attr.id) {
                  <fieldset class="mt-3">
                    <legend class="mb-1.5 text-xs font-bold uppercase text-muted">
                      {{ attr.name_en }}
                    </legend>
                    <div class="flex flex-wrap gap-1.5">
                      @for (v of attr.values; track v.id) {
                        @let on = pickSelection()[attr.id] === v.id;
                        @let available = isPickAvailable(attr.id, v.id);
                        <button
                          type="button"
                          class="rounded-md border px-2.5 py-1 text-xs font-semibold"
                          [class]="
                            on
                              ? 'border-brand-500 bg-brand-500 text-white'
                              : available
                                ? 'border-line hover:border-brand-400'
                                : 'border-dashed border-line text-gray-400 line-through'
                          "
                          (click)="choosePickAttr(attr.id, v.id)"
                        >
                          {{ v.label_en }}
                        </button>
                      }
                    </div>
                  </fieldset>
                }

                <div class="mt-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    class="btn-outline px-3 py-1.5 text-xs"
                    (click)="pickingProduct.set(null)"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    class="btn-primary px-4 py-1.5 text-xs"
                    [disabled]="!pickedVariant()?.in_stock"
                    (click)="confirmPickedProduct()"
                  >
                    {{ pickedVariant()?.in_stock ? 'Add to order' : ('product.outOfStock' | t) }}
                  </button>
                </div>
              </div>
            }
          </div>

          <!-- Selected items list -->
          <div class="mt-4 rounded-xl border border-line bg-white">
            <div
              class="flex items-center justify-between border-b border-line px-4 py-2.5 text-xs font-semibold text-muted"
            >
              <span>{{ 'oneClick.selectedProducts' | t }}</span>
              <span>{{ 'cart.subtotal' | t }}</span>
            </div>
            @if (selectedItems().length === 0) {
              <p class="p-6 text-center text-sm text-muted">{{ 'oneClick.emptyProducts' | t }}</p>
            } @else {
              <ul class="divide-y divide-line">
                @for (item of selectedItems(); track item.variantId) {
                  <li class="flex items-center gap-3 p-3">
                    <img
                      [src]="item.imageUrl"
                      [alt]="item.productName"
                      class="h-14 w-12 shrink-0 rounded object-cover"
                    />
                    <div class="min-w-0 flex-1">
                      <a
                        [routerLink]="['/product', item.productSlug]"
                        class="line-clamp-1 text-sm font-semibold hover:text-brand-600"
                        >{{ item.productName }}</a
                      >
                      <p class="text-xs text-muted">{{ item.variantLabel }}</p>
                      <div class="mt-1.5 inline-flex items-center gap-1">
                        <button
                          type="button"
                          class="size-8 rounded-md border border-line text-sm font-bold hover:border-brand-400"
                          aria-label="Decrease quantity"
                          (click)="updateItemQty(item.variantId, -1)"
                        >
                          −
                        </button>
                        <span class="min-w-6 text-center text-xs font-semibold">{{
                          item.qty
                        }}</span>
                        <button
                          type="button"
                          class="size-8 rounded-md border border-line text-sm font-bold hover:border-brand-400"
                          aria-label="Increase quantity"
                          (click)="updateItemQty(item.variantId, 1)"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          class="ml-1 inline-flex items-center justify-center size-8 rounded-md border border-line text-red-700 hover:bg-red-50"
                          aria-label="Remove item"
                          (click)="removeItem(item.variantId)"
                        >
                          <sc-icon name="x" class="size-4" />
                        </button>
                      </div>
                    </div>
                    <span class="shrink-0 text-sm font-bold text-brand-600">{{
                      item.unitPrice * item.qty | taka
                    }}</span>
                  </li>
                }
              </ul>
            }
          </div>
        </section>

        <!-- Step 2: Billing Details & Smart Auto-Fill -->
        <form novalidate (submit)="$event.preventDefault(); submitOrder()">
          <h2 class="mb-3 text-base font-bold sm:text-lg">{{ 'oneClick.step2' | t }}</h2>

          <!-- Smart Auto-Fill box -->
          <div class="mb-5 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/40 p-4">
            <label class="block">
              <span class="mb-2 block text-xs font-bold text-brand-700">
                {{ 'oneClick.smartAutofill' | t }}
              </span>
              <textarea
                class="input min-h-20 bg-white text-sm"
                [placeholder]="'oneClick.autofillPlaceholder' | t"
                [value]="autofillText()"
                (input)="autofillText.set($any($event.target).value)"
                (paste)="onAutofillPaste($event)"
              ></textarea>
            </label>
            <div class="mt-2 flex justify-end">
              <button
                type="button"
                class="btn-primary px-4 py-1.5 text-xs"
                [disabled]="!autofillText().trim()"
                (click)="applyAutofill(autofillText())"
              >
                {{ 'oneClick.autofillBtn' | t }}
              </button>
            </div>
          </div>

          <div class="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div class="space-y-4">
              <div class="grid gap-3 sm:grid-cols-2">
                <label class="block">
                  <span class="label">Full name *</span>
                  <input
                    class="input"
                    autocomplete="name"
                    maxlength="80"
                    [value]="name()"
                    (input)="name.set($any($event.target).value)"
                  />
                  @if (attempted() && errors().name) {
                    <span class="field-error">{{ errors().name }}</span>
                  }
                </label>
                <label class="block">
                  <span class="label">Mobile number *</span>
                  <input
                    class="input"
                    type="tel"
                    inputmode="tel"
                    autocomplete="tel"
                    placeholder="01XXXXXXXXX"
                    maxlength="16"
                    [value]="phone()"
                    (input)="phone.set($any($event.target).value)"
                  />
                  @if (attempted() && errors().phone) {
                    <span class="field-error">{{ errors().phone }}</span>
                  }
                </label>
              </div>

              <label class="block">
                <span class="label">Full address *</span>
                <textarea
                  class="input min-h-20"
                  autocomplete="street-address"
                  maxlength="255"
                  placeholder="House, road, flat, area, district"
                  [value]="addressLine()"
                  (input)="addressLine.set($any($event.target).value)"
                ></textarea>
                @if (attempted() && errors().addressLine) {
                  <span class="field-error">{{ errors().addressLine }}</span>
                }
              </label>

              <label class="block">
                <span class="label">Order note (optional)</span>
                <input
                  class="input"
                  maxlength="500"
                  placeholder="e.g. call before delivery"
                  [value]="note()"
                  (input)="note.set($any($event.target).value)"
                />
              </label>

              <!-- Quick Shipping Method Cards -->
              <div>
                <p class="mb-2 text-sm font-bold">{{ 'oneClick.shippingMethod' | t }}</p>
                <div
                  class="grid gap-2 sm:grid-cols-2"
                  role="radiogroup"
                  aria-label="Shipping method"
                >
                  <label
                    class="flex cursor-pointer items-center justify-between rounded-lg border-2 p-3 text-sm transition"
                    [class]="
                      deliveryZone() === 'inside_dhaka'
                        ? 'border-brand-500 bg-brand-50 font-semibold'
                        : 'border-line'
                    "
                  >
                    <span class="flex items-center gap-2">
                      <input
                        type="radio"
                        name="deliveryZone"
                        class="accent-brand-500"
                        [checked]="deliveryZone() === 'inside_dhaka'"
                        (change)="selectQuickZone('inside_dhaka')"
                      />
                      {{ 'oneClick.insideDhaka' | t }}
                    </span>
                    <span class="font-bold text-brand-600">৳70</span>
                  </label>
                  <label
                    class="flex cursor-pointer items-center justify-between rounded-lg border-2 p-3 text-sm transition"
                    [class]="
                      deliveryZone() === 'outside_dhaka'
                        ? 'border-brand-500 bg-brand-50 font-semibold'
                        : 'border-line'
                    "
                  >
                    <span class="flex items-center gap-2">
                      <input
                        type="radio"
                        name="deliveryZone"
                        class="accent-brand-500"
                        [checked]="deliveryZone() === 'outside_dhaka'"
                        (change)="selectQuickZone('outside_dhaka')"
                      />
                      {{ 'oneClick.outsideDhaka' | t }}
                    </span>
                    <span class="font-bold text-brand-600">৳130</span>
                  </label>
                </div>
                <button
                  type="button"
                  class="mt-2 text-xs font-semibold text-brand-600 underline"
                  (click)="showExactArea.update((v) => !v)"
                >
                  {{
                    showExactArea()
                      ? 'Hide exact area selector'
                      : 'Choose exact division / district / area'
                  }}
                </button>
                @if (showExactArea()) {
                  <div class="mt-2 rounded-lg border border-line p-3">
                    <sc-area-picker [(areaId)]="areaId" [invalid]="attempted()" />
                  </div>
                }
                @if (attempted() && errors().areaId) {
                  <span class="field-error mt-1 block">{{ errors().areaId }}</span>
                }
              </div>

              <!-- Payment Method -->
              <div>
                <p class="mb-2 text-sm font-bold">{{ 'checkout.payment' | t }}</p>
                <div class="space-y-2" role="radiogroup" aria-label="Payment method">
                  @for (opt of paymentOptions; track opt.value) {
                    <label
                      class="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                      [class]="
                        method() === opt.value ? 'border-brand-500 bg-brand-50' : 'border-line'
                      "
                    >
                      <input
                        type="radio"
                        name="oneClickPayment"
                        class="mt-1 accent-brand-500"
                        [value]="opt.value"
                        [checked]="method() === opt.value"
                        (change)="method.set(opt.value)"
                      />
                      <span>
                        <b class="text-sm">{{ opt.label }}</b>
                        <span class="block text-xs text-muted">{{ opt.hint }}</span>
                      </span>
                    </label>
                  }
                </div>
              </div>
            </div>

            <!-- Summary & Coupon -->
            <aside class="h-fit space-y-4 rounded-xl border border-line bg-gray-50/70 p-4">
              <h3 class="font-bold">{{ 'checkout.summary' | t }}</h3>

              <div class="flex gap-1.5">
                <input
                  type="text"
                  class="input min-w-0 flex-1 bg-white text-xs"
                  [placeholder]="'checkout.couponPlaceholder' | t"
                  [value]="couponDraft()"
                  (input)="couponDraft.set($any($event.target).value)"
                />
                <button
                  type="button"
                  class="btn-primary shrink-0 px-3 py-1.5 text-xs"
                  (click)="applyCoupon()"
                >
                  {{ 'checkout.applyCoupon' | t }}
                </button>
              </div>
              @if (appliedCoupon()) {
                <p class="flex items-center justify-between text-xs text-green-700">
                  <span
                    >Coupon: <b>{{ appliedCoupon() }}</b></span
                  >
                  <button type="button" class="underline" (click)="clearCoupon()">
                    {{ 'checkout.removeCoupon' | t }}
                  </button>
                </p>
              }

              <dl class="space-y-2 border-t border-line pt-3 text-sm">
                @if (quote.hasValue()) {
                  @let q = quote.value();
                  <div class="flex justify-between">
                    <dt>{{ 'cart.subtotal' | t }}</dt>
                    <dd>{{ q.subtotal | taka }}</dd>
                  </div>
                  @if (+q.discount_total > 0) {
                    <div class="flex justify-between text-green-700">
                      <dt>Discount</dt>
                      <dd>−{{ q.discount_total | taka }}</dd>
                    </div>
                  }
                  <div class="flex justify-between">
                    <dt>Delivery ({{ q.zone }})</dt>
                    <dd>{{ +q.shipping_fee === 0 ? 'Free' : (q.shipping_fee | taka) }}</dd>
                  </div>
                  <div class="flex justify-between border-t border-line pt-2 text-base font-bold">
                    <dt>Total</dt>
                    <dd class="text-brand-600">{{ q.grand_total | taka }}</dd>
                  </div>
                } @else {
                  <div class="flex justify-between">
                    <dt>{{ 'cart.subtotal' | t }}</dt>
                    <dd>{{ localSubtotal() | taka }}</dd>
                  </div>
                  <div class="flex justify-between text-xs text-muted">
                    <dt>Delivery</dt>
                    <dd>{{ deliveryZone() === 'inside_dhaka' ? '৳70' : '৳130' }}</dd>
                  </div>
                }
              </dl>
              @if (quote.hasValue() && quote.value().coupon_error) {
                <p class="field-error">{{ quote.value().coupon_error }}</p>
              }

              @if (otpStep()) {
                <div class="space-y-2 rounded-lg border border-brand-200 bg-brand-50 p-3">
                  <p class="text-xs font-semibold">Verify your phone to confirm this order</p>
                  @if (otpDebug()) {
                    <p class="text-xs text-muted">Dev code: {{ otpDebug() }}</p>
                  }
                  <div class="flex gap-2">
                    <input
                      class="input bg-white tracking-widest"
                      inputmode="numeric"
                      maxlength="8"
                      placeholder="Code"
                      aria-label="Verification code"
                      [value]="otpCode()"
                      (input)="otpCode.set($any($event.target).value)"
                    />
                    <button
                      type="button"
                      class="btn-primary shrink-0"
                      [disabled]="placing()"
                      (click)="verifyOtpAndPlace()"
                    >
                      Verify
                    </button>
                  </div>
                </div>
              } @else {
                <button
                  type="submit"
                  class="btn-primary w-full rounded-full py-3 text-base font-bold"
                  [disabled]="placing() || selectedItems().length === 0"
                >
                  {{ placing() ? 'Placing order…' : ('oneClick.confirmOrder' | t) }}
                </button>
              }
              <p class="text-center text-xs text-muted">
                <sc-icon name="package" class="mr-1 inline-block size-4 align-[-0.2em]" /> Plain,
                private packaging · Cash on delivery nationwide
              </p>
            </aside>
          </div>
        </form>
      </div>
    </div>
  `,
})
export class OneClickOrderPage {
  private readonly catalog = inject(CatalogService);
  private readonly imageSearch = inject(ImageSearchStore);
  private readonly locations = inject(LocationService);
  private readonly orders = inject(OrderService);
  private readonly auth = inject(AuthStore);
  private readonly affiliateRef = inject(AffiliateRef);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  protected readonly i18n = inject(I18nStore);

  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly paymentOptions = PAYMENT_OPTIONS;

  // Step 1: Product picker state
  private readonly search$ = new Subject<string>();
  protected readonly searchQuery = signal('');
  protected readonly searching = signal(false);
  protected readonly searchResults = signal<SearchHit[]>([]);
  protected readonly pickingProduct = signal<ProductDetail | null>(null);
  protected readonly pickSelection = linkedSignal<Selection>(() => {
    const p = this.pickingProduct();
    return p ? initialSelection(p.attributes, p.variants) : {};
  });
  protected readonly pickedVariant = computed(() => {
    const p = this.pickingProduct();
    return p ? matchVariant(p.attributes, p.variants, this.pickSelection()) : null;
  });
  protected readonly selectedItems = signal<QuickOrderItem[]>([]);
  protected readonly localSubtotal = computed(() =>
    this.selectedItems().reduce((sum, item) => sum + item.unitPrice * item.qty, 0),
  );

  // Step 2: Billing & delivery state
  protected readonly autofillText = signal('');
  protected readonly name = signal(this.auth.user()?.full_name ?? '');
  protected readonly phone = signal(localPhone(this.auth.user()?.phone));
  protected readonly addressLine = signal('');
  protected readonly note = signal('');
  protected readonly deliveryZone = signal<'inside_dhaka' | 'outside_dhaka'>('inside_dhaka');
  protected readonly showExactArea = signal(false);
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

  private insideDhakaAreaId: number | null = null;
  private outsideDhakaAreaId: number | null = null;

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
      const area = this.areaId();
      const lines = this.selectedItems();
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

  private readonly idempotencyKey = linkedSignal({
    source: () => [
      this.areaId(),
      this.method(),
      this.normalizedPhone(),
      this.addressLine(),
      this.selectedItems()
        .map((i) => `${i.variantId}:${i.qty}`)
        .join(','),
    ],
    computation: () => newIdempotencyKey(),
  });

  constructor() {
    inject(Seo).set(
      '1-Click Order',
      'Upload a photo or paste your WhatsApp/Messenger address to order in 1 click.',
    );

    this.search$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) => {
          if (q.length < 2) return of([] as SearchHit[]);
          this.searching.set(true);
          return this.catalog.suggest(q).pipe(
            catchError(() => of({ products: [], categories: [] })),
            switchMap((res) => {
              this.searching.set(false);
              return of(res.products);
            }),
          );
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((hits) => this.searchResults.set(hits));

    // Resolve default Inside Dhaka & Outside Dhaka area IDs so quick delivery cards work immediately.
    void this.resolveDefaultAreas();

    effect(() => {
      // Keep areaId synced if quick zone changes before exact picker is used
      const zone = this.deliveryZone();
      if (this.showExactArea()) return;
      const resolved = zone === 'inside_dhaka' ? this.insideDhakaAreaId : this.outsideDhakaAreaId;
      if (resolved && this.areaId() !== resolved) this.areaId.set(resolved);
    });
  }

  private async resolveDefaultAreas(): Promise<void> {
    try {
      const divisions = await firstValueFrom(this.locations.divisions());
      const dhakaDiv = divisions.find((d) => /dhaka/i.test(d.name_en)) ?? divisions[0];
      const otherDiv = divisions.find((d) => !/dhaka/i.test(d.name_en)) ?? dhakaDiv;

      if (dhakaDiv) {
        const districts = await firstValueFrom(this.locations.districts(dhakaDiv.id));
        const dhakaDist = districts.find((d) => /^dhaka$/i.test(d.name_en)) ?? districts[0];
        if (dhakaDist) {
          const areas = await firstValueFrom(this.locations.areas(dhakaDist.id));
          this.insideDhakaAreaId = areas[0]?.id ?? null;
        }
        const outsideInDhaka = districts.find(
          (d) => !/^(dhaka|gazipur|narayanganj)$/i.test(d.name_en),
        );
        if (outsideInDhaka) {
          const areas = await firstValueFrom(this.locations.areas(outsideInDhaka.id));
          if (areas[0]) this.outsideDhakaAreaId = areas[0].id;
        }
      }
      if (!this.outsideDhakaAreaId && otherDiv) {
        const districts = await firstValueFrom(this.locations.districts(otherDiv.id));
        for (const dist of districts) {
          const areas = await firstValueFrom(this.locations.areas(dist.id));
          if (areas[0]) {
            this.outsideDhakaAreaId = areas[0].id;
            break;
          }
        }
      }
      if (!this.outsideDhakaAreaId) this.outsideDhakaAreaId = this.insideDhakaAreaId;
      if (!this.areaId()) {
        this.areaId.set(
          this.deliveryZone() === 'inside_dhaka' ? this.insideDhakaAreaId : this.outsideDhakaAreaId,
        );
      }
    } catch {
      /* user can still select via exact area picker */
    }
  }

  protected onSearchInput(q: string): void {
    this.searchQuery.set(q);
    this.search$.next(q.trim());
  }

  protected async onFilePicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await this.runImageSearch(file);
  }

  protected async onPaste(event: ClipboardEvent): Promise<void> {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const blob = items[i].getAsFile();
        if (blob) {
          event.preventDefault();
          await this.runImageSearch(blob);
          return;
        }
      }
    }
  }

  private async runImageSearch(blob: Blob): Promise<void> {
    this.searching.set(true);
    try {
      const hits = await this.imageSearch.search(blob);
      this.searchResults.set(
        hits.map((h) => ({
          slug: h.slug,
          name: h.name,
          image_url: h.image_url,
          price: h.price,
        })),
      );
      if (hits.length === 0) this.toasts.info('No visually matching products found.');
    } catch (err) {
      this.toasts.error(imageSearchError(err));
    } finally {
      this.searching.set(false);
    }
  }

  protected async pickProduct(slug: string): Promise<void> {
    try {
      const detail = await firstValueFrom(this.catalog.product(slug));
      if (detail.variants.length === 1 && detail.variants[0].in_stock) {
        this.appendVariant(detail, detail.variants[0].id);
        return;
      }
      this.pickingProduct.set(detail);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    }
  }

  protected isPickAvailable(attributeId: number, valueId: number): boolean {
    const p = this.pickingProduct();
    return p ? isValueAvailable(attributeId, valueId, p.variants, this.pickSelection()) : false;
  }

  protected choosePickAttr(attributeId: number, valueId: number): void {
    this.pickSelection.update((s) => ({ ...s, [attributeId]: valueId }));
  }

  protected confirmPickedProduct(): void {
    const prod = this.pickingProduct();
    const v = this.pickedVariant();
    if (!prod || !v || !v.in_stock) return;
    this.appendVariant(prod, v.id);
    this.pickingProduct.set(null);
  }

  private appendVariant(prod: ProductDetail, variantId: number): void {
    const v = prod.variants.find((x) => x.id === variantId);
    if (!v) return;
    this.selectedItems.update((list) => {
      const existing = list.find((i) => i.variantId === v.id);
      if (existing) {
        return list.map((i) =>
          i.variantId === v.id ? { ...i, qty: Math.min(i.maxQty, i.qty + 1) } : i,
        );
      }
      return [
        ...list,
        {
          variantId: v.id,
          productSlug: prod.slug,
          productName: this.i18n.pick(prod.name_en, prod.name_bn),
          variantLabel: v.label,
          imageUrl: prod.images[0]?.url || this.placeholder,
          unitPrice: Number(v.price) || 0,
          maxQty: Math.min(10, Math.max(1, v.available)),
          qty: 1,
        },
      ];
    });
    this.toasts.success('Added to order list.');
  }

  protected updateItemQty(variantId: number, delta: number): void {
    this.selectedItems.update((list) =>
      list
        .map((i) =>
          i.variantId === variantId
            ? { ...i, qty: Math.max(0, Math.min(i.maxQty, i.qty + delta)) }
            : i,
        )
        .filter((i) => i.qty > 0),
    );
  }

  protected removeItem(variantId: number): void {
    this.selectedItems.update((list) => list.filter((i) => i.variantId !== variantId));
  }

  protected onAutofillPaste(event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text');
    if (pasted) {
      setTimeout(() => this.applyAutofill(pasted), 0);
    }
  }

  protected applyAutofill(raw: string): void {
    const parsed = parseOrderText(raw);
    if (parsed.name) this.name.set(parsed.name);
    if (parsed.phone) this.phone.set(parsed.phone);
    if (parsed.address) this.addressLine.set(parsed.address);
    if (parsed.zoneHint) this.selectQuickZone(parsed.zoneHint);
    if (parsed.name || parsed.phone || parsed.address) {
      this.toasts.success('Billing details auto-filled!');
    }
  }

  protected selectQuickZone(zone: 'inside_dhaka' | 'outside_dhaka'): void {
    this.deliveryZone.set(zone);
    this.showExactArea.set(false);
    const id = zone === 'inside_dhaka' ? this.insideDhakaAreaId : this.outsideDhakaAreaId;
    if (id) this.areaId.set(id);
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
    if (this.selectedItems().length === 0) {
      this.toasts.error('Please select at least one product.');
      return;
    }
    if (Object.keys(this.errors()).length > 0) {
      this.toasts.error('Please fill in your name, mobile number, and address.');
      return;
    }
    const q = this.quote.hasValue() ? this.quote.value() : null;
    if (q?.requires_otp && !this.otpToken()) {
      await this.sendOtp();
      return;
    }
    await this.place();
  }

  private async sendOtp(): Promise<void> {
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
        items: this.selectedItems().map((i) => ({ variant_id: i.variantId, qty: i.qty })),
      };
      const result = await firstValueFrom(this.orders.place(payload, this.idempotencyKey()));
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
      }
    } finally {
      this.placing.set(false);
    }
  }
}
