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

import { TakaPipe } from '@shecozy/core/format';
import { OrderService } from '@shecozy/core/services';
import { Toasts } from '@shecozy/core/toasts';
import { AreaPickerComponent } from '@shecozy/shared/area-picker';
import { normalizeDigits, parseOrderText } from '@shecozy/shared/smart-autofill';
import { CatalogAdminApi, OrdersApi } from '../../core/admin.services';
import { AdminOrderSource, AdminProduct, AdminVariant } from '../../core/admin.types';
import { actionRunner } from '../../shared/ui';

interface PosLine {
  variantId: number;
  productName: string;
  variantLabel: string;
  sku: string;
  price: number;
  available: number;
  qty: number;
}

/** Per-line quantity cap for staff-entered orders (mirrors the storefront cart limit). */
const MAX_LINE_QTY = 10;
const MIN_NAME_LENGTH = 2;
const MIN_ADDRESS_LENGTH = 5;

/** Normalise a Bangladeshi mobile number to 01XXXXXXXXX, or null when invalid. */
export function normalizeBdMobile(raw: string): string | null {
  const digits = normalizeDigits(raw).replace(/\D/g, '');
  const local = digits.startsWith('880') ? '0' + digits.slice(3) : digits;
  return /^01[3-9]\d{8}$/.test(local) ? local : null;
}

const SOURCES: readonly { value: AdminOrderSource; label: string }[] = [
  { value: 'admin_phone', label: 'Phone Call' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'facebook', label: 'Facebook / Messenger' },
];

/**
 * Staff POS / Manual Order Entry (/orders/new) for Phone, WhatsApp, and Facebook orders.
 * Uses POST /api/v1/admin/orders and includes Smart Auto-Fill for pasted WhatsApp/Messenger texts.
 */
@Component({
  selector: 'sca-order-create-page',
  imports: [RouterLink, TakaPipe, AreaPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <a routerLink="/orders" class="text-sm font-semibold text-muted hover:text-brand-600"
          >← Orders</a
        >
        <h1 class="mt-1 text-xl font-bold">Create Order (POS / Phone / WhatsApp)</h1>
      </div>
    </div>

    <div class="grid gap-5 lg:grid-cols-[1fr_380px]">
      <!-- Left: Product Picker + Customer/Address -->
      <div class="space-y-5">
        <!-- Product Search & Variant Selector -->
        <section class="card p-4">
          <h2 class="mb-3 font-bold">1. Add Products</h2>
          <form class="flex gap-2" (submit)="$event.preventDefault(); searchTerm.set(searchDraft().trim())">
            <input
              type="search"
              class="input flex-1"
              placeholder="Search product name or SKU…"
              aria-label="Search catalog products"
              [value]="searchDraft()"
              (input)="searchDraft.set($any($event.target).value)"
            />
            <button type="submit" class="btn-dark">Search</button>
          </form>

          @if (searchResults.hasValue() && searchResults.value().items.length) {
            <ul class="mt-3 max-h-56 divide-y divide-line overflow-auto rounded-lg border border-line">
              @for (p of searchResults.value().items; track p.id) {
                <li class="flex items-center justify-between gap-3 p-2.5 text-sm hover:bg-gray-50">
                  <div class="flex min-w-0 items-center gap-2.5">
                    @if (p.image_url) {
                      <img [src]="p.image_url" alt="" class="h-10 w-10 rounded object-cover" />
                    }
                    <div class="min-w-0">
                      <p class="truncate font-semibold">{{ p.name_en }}</p>
                      <p class="text-xs text-muted">
                        {{ p.price_min | taka }} · Stock: {{ p.total_stock }}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn-outline shrink-0 py-1 text-xs"
                    [disabled]="loadingProductId() === p.id"
                    (click)="inspectProduct(p.id)"
                  >
                    {{ loadingProductId() === p.id ? 'Loading…' : 'Select variant' }}
                  </button>
                </li>
              }
            </ul>
          } @else if (searchTerm() && !searchResults.isLoading()) {
            <p class="mt-3 text-sm text-muted">No active products matched “{{ searchTerm() }}”.</p>
          }

          @if (selectedProduct(); as prod) {
            <div class="mt-3 rounded-lg border border-brand-200 bg-brand-50/50 p-3">
              <div class="mb-2 flex items-center justify-between">
                <p class="text-sm font-bold">{{ prod.name_en }}</p>
                <button
                  type="button"
                  class="text-lg leading-none text-muted hover:text-ink"
                  aria-label="Close variants"
                  (click)="selectedProduct.set(null)"
                >
                  ×
                </button>
              </div>
              <div class="grid gap-2 sm:grid-cols-2">
                @for (v of prod.variants; track v.id) {
                  <button
                    type="button"
                    class="flex items-center justify-between rounded-md border bg-white px-3 py-2 text-left text-xs transition hover:border-brand-500 disabled:opacity-50"
                    [disabled]="!v.is_active || v.available <= 0"
                    (click)="addVariant(prod, v)"
                  >
                    <span>
                      <b class="block text-ink">{{ v.label || v.sku }}</b>
                      <span class="font-mono text-[11px] text-muted">{{ v.sku }} · Stock {{ v.available }}</span>
                    </span>
                    <span class="font-bold text-brand-600">+ {{ v.price | taka }}</span>
                  </button>
                }
              </div>
            </div>
          }
        </section>

        <!-- Smart Auto-Fill + Customer Details -->
        <section class="card space-y-4 p-4">
          <h2 class="font-bold">2. Customer &amp; Delivery</h2>

          <div class="rounded-lg border border-dashed border-brand-300 bg-brand-50/40 p-3">
            <label class="block">
              <span class="mb-1.5 block text-xs font-bold text-brand-700">
                ⚡ Smart Auto-Fill — Paste WhatsApp / Messenger message
              </span>
              <textarea
                class="input min-h-16 bg-white text-xs"
                placeholder="e.g. Sumaiya Akter, 01711223344, House 10, Road 5, Uttara, Dhaka"
                [value]="autofillDraft()"
                (input)="autofillDraft.set($any($event.target).value)"
              ></textarea>
            </label>
            <div class="mt-2 flex justify-end">
              <button
                type="button"
                class="btn-primary py-1 text-xs"
                [disabled]="!autofillDraft().trim()"
                (click)="applyAutofill()"
              >
                Auto-Fill Fields
              </button>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-3">
            <label class="block">
              <span class="label">Order source *</span>
              <select
                class="input"
                [value]="source()"
                (change)="source.set($any($event.target).value)"
              >
                @for (s of sources; track s.value) {
                  <option [value]="s.value">{{ s.label }}</option>
                }
              </select>
            </label>
            <label class="block">
              <span class="label">Customer name *</span>
              <input
                class="input"
                maxlength="120"
                [value]="name()"
                (input)="name.set($any($event.target).value)"
              />
            </label>
            <label class="block">
              <span class="label">Mobile number *</span>
              <input
                class="input"
                type="tel"
                placeholder="01XXXXXXXXX"
                maxlength="16"
                [value]="phone()"
                (input)="phone.set($any($event.target).value)"
              />
            </label>
          </div>

          <sc-area-picker [(areaId)]="areaId" [invalid]="attempted()" />

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="block">
              <span class="label">Full address *</span>
              <input
                class="input"
                maxlength="255"
                placeholder="House, road, flat, area"
                [value]="addressLine()"
                (input)="addressLine.set($any($event.target).value)"
              />
            </label>
            <label class="block">
              <span class="label">Landmark (optional)</span>
              <input
                class="input"
                maxlength="120"
                [value]="landmark()"
                (input)="landmark.set($any($event.target).value)"
              />
            </label>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="block">
              <span class="label">Payment method</span>
              <select
                class="input"
                [value]="paymentMethod()"
                (change)="paymentMethod.set($any($event.target).value)"
              >
                <option value="cod">Cash on delivery (COD)</option>
                <option value="bkash">bKash</option>
                <option value="sslcommerz">Card / Bank / SSLCommerz</option>
              </select>
            </label>
            <label class="block">
              <span class="label">Coupon code (optional)</span>
              <input
                class="input uppercase"
                maxlength="40"
                [value]="couponCode()"
                (input)="couponCode.set($any($event.target).value)"
              />
            </label>
          </div>

          <label class="block">
            <span class="label">Order note (optional)</span>
            <input
              class="input"
              maxlength="500"
              placeholder="Delivery instructions or staff note"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
            />
          </label>
        </section>
      </div>

      <!-- Right: Selected Items & Totals -->
      <aside class="card h-fit space-y-4 p-4 lg:sticky lg:top-20">
        <h2 class="font-bold">Order Items ({{ totalQty() }})</h2>
        @if (lines().length === 0) {
          <p class="rounded-lg bg-gray-50 p-6 text-center text-sm text-muted">
            Search and add products on the left.
          </p>
        } @else {
          <ul class="max-h-72 divide-y divide-line overflow-auto text-sm">
            @for (line of lines(); track line.variantId) {
              <li class="flex items-start justify-between gap-2 py-2.5">
                <div class="min-w-0 flex-1">
                  <p class="truncate font-semibold">{{ line.productName }}</p>
                  <p class="text-xs text-muted">{{ line.variantLabel }} · {{ line.sku }}</p>
                  <div class="mt-1 inline-flex items-center gap-1">
                    <button
                      type="button"
                      class="h-6 w-6 rounded border border-line text-xs font-bold"
                      aria-label="Decrease quantity"
                      (click)="changeQty(line.variantId, -1)"
                    >
                      −
                    </button>
                    <span class="min-w-6 text-center text-xs font-semibold">{{ line.qty }}</span>
                    <button
                      type="button"
                      class="h-6 w-6 rounded border border-line text-xs font-bold"
                      aria-label="Increase quantity"
                      (click)="changeQty(line.variantId, 1)"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      class="ml-1 h-6 w-6 rounded border border-line text-xs text-red-600"
                      aria-label="Remove item"
                      (click)="removeLine(line.variantId)"
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <span class="shrink-0 font-semibold">{{ line.price * line.qty | taka }}</span>
              </li>
            }
          </ul>
        }

        <dl class="space-y-1.5 border-t border-line pt-3 text-sm">
          @if (quote.hasValue()) {
            @let q = quote.value();
            <div class="flex justify-between"><dt>Subtotal</dt><dd>{{ q.subtotal | taka }}</dd></div>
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
            @if (q.coupon_error) {
              <p class="field-error">{{ q.coupon_error }}</p>
            }
          } @else {
            <div class="flex justify-between"><dt>Subtotal</dt><dd>{{ subtotal() | taka }}</dd></div>
            <p class="text-xs text-muted">Choose a delivery area to calculate shipping.</p>
          }
        </dl>

        <button
          type="button"
          class="btn-primary w-full py-2.5 text-base"
          [disabled]="busy() || lines().length === 0"
          (click)="submit()"
        >
          {{ busy() ? 'Creating order…' : 'Create Order' }}
        </button>
      </aside>
    </div>
  `,
})
export class OrderCreatePage {
  private readonly catalog = inject(CatalogAdminApi);
  private readonly orders = inject(OrdersApi);
  private readonly storefrontOrders = inject(OrderService);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  protected readonly sources = SOURCES;
  protected readonly busy = this.runner.busy;

  protected readonly searchDraft = signal('');
  protected readonly searchTerm = signal('');
  protected readonly loadingProductId = signal<number | null>(null);
  protected readonly selectedProduct = signal<AdminProduct | null>(null);
  protected readonly lines = signal<PosLine[]>([]);

  protected readonly autofillDraft = signal('');
  protected readonly source = signal<AdminOrderSource>('whatsapp');
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly areaId = signal<number | null>(null);
  protected readonly addressLine = signal('');
  protected readonly landmark = signal('');
  protected readonly paymentMethod = signal<'cod' | 'bkash' | 'sslcommerz'>('cod');
  protected readonly couponCode = signal('');
  protected readonly note = signal('');
  protected readonly attempted = signal(false);

  protected readonly searchResults = rxResource({
    params: () => ({ q: this.searchTerm() || null, status: 'active' }),
    stream: ({ params }) => this.catalog.products(params),
  });

  protected readonly totalQty = computed(() => this.lines().reduce((s, l) => s + l.qty, 0));
  protected readonly subtotal = computed(() =>
    this.lines().reduce((s, l) => s + l.price * l.qty, 0),
  );

  protected readonly quote = rxResource({
    params: () => {
      const area = this.areaId();
      const items = this.lines();
      if (!area || items.length === 0) return undefined;
      return {
        area,
        method: this.paymentMethod(),
        phone: this.phone().trim() || null,
        coupon: this.couponCode().trim().toUpperCase() || null,
        items: items.map((l) => ({ variant_id: l.variantId, qty: l.qty })),
      };
    },
    stream: ({ params }) =>
      this.storefrontOrders.quote(
        params.area,
        params.method,
        params.phone,
        params.coupon,
        params.items,
      ),
  });

  protected async inspectProduct(id: number): Promise<void> {
    this.loadingProductId.set(id);
    try {
      const prod = await firstValueFrom(this.catalog.product(id));
      this.selectedProduct.set(prod);
    } catch {
      this.toasts.error('Could not load product variants.');
    } finally {
      this.loadingProductId.set(null);
    }
  }

  protected addVariant(prod: AdminProduct, v: AdminVariant): void {
    this.lines.update((list) => {
      const existing = list.find((i) => i.variantId === v.id);
      if (existing) {
        return list.map((i) =>
          i.variantId === v.id ? { ...i, qty: Math.min(MAX_LINE_QTY, i.available, i.qty + 1) } : i,
        );
      }
      return [
        ...list,
        {
          variantId: v.id,
          productName: prod.name_en,
          variantLabel: v.label || v.sku,
          sku: v.sku,
          price: Number(v.price) || 0,
          available: v.available,
          qty: 1,
        },
      ];
    });
  }

  protected changeQty(variantId: number, delta: number): void {
    this.lines.update((list) =>
      list
        .map((i) =>
          i.variantId === variantId
            ? { ...i, qty: Math.max(0, Math.min(MAX_LINE_QTY, i.available, i.qty + delta)) }
            : i,
        )
        .filter((i) => i.qty > 0),
    );
  }

  protected removeLine(variantId: number): void {
    this.lines.update((list) => list.filter((i) => i.variantId !== variantId));
  }

  protected applyAutofill(): void {
    const parsed = parseOrderText(this.autofillDraft());
    if (parsed.name) this.name.set(parsed.name);
    if (parsed.phone) this.phone.set(parsed.phone);
    if (parsed.address) this.addressLine.set(parsed.address);
    if (parsed.name || parsed.phone || parsed.address) {
      this.toasts.success('Customer fields filled from message.');
    }
  }

  protected async submit(): Promise<void> {
    this.attempted.set(true);
    const name = this.name().trim();
    const phone = normalizeBdMobile(this.phone());
    const addressLine = this.addressLine().trim();
    const areaId = this.areaId();
    if (this.lines().length === 0) {
      this.toasts.error('Add at least one product.');
      return;
    }
    if (!phone) {
      this.toasts.error('Enter a valid Bangladeshi mobile number (01XXXXXXXXX).');
      return;
    }
    if (name.length < MIN_NAME_LENGTH || addressLine.length < MIN_ADDRESS_LENGTH || !areaId) {
      this.toasts.error('Fill in customer name, delivery area and full address.');
      return;
    }
    let createdCode: string | null = null;
    const ok = await this.runner.run(async () => {
      const order = await firstValueFrom(
        this.orders.create({
          customer: { name, phone },
          address: { area_id: areaId, address_line: addressLine, landmark: this.landmark().trim() || null },
          items: this.lines().map((l) => ({ variant_id: l.variantId, qty: l.qty })),
          payment_method: this.paymentMethod(),
          coupon_code: this.couponCode().trim().toUpperCase() || null,
          note: this.note().trim() || null,
          source: this.source(),
        }),
      );
      createdCode = order.code;
    }, 'Order created');
    if (ok && createdCode) {
      await this.router.navigate(['/orders', createdCode]);
    }
  }
}
