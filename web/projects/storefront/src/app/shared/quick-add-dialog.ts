import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { CartStore } from '../core/cart.store';
import { TakaPipe } from '../core/format';
import { I18nStore } from '../core/i18n.store';
import { TPipe } from '../core/t.pipe';
import {
  Selection,
  initialSelection,
  isValueAvailable,
  matchVariant,
} from '../features/product/variant-picker';
import { PLACEHOLDER_IMAGE } from './product-card';
import { QuickAddStore } from './quick-add.store';

const MAX_QTY = 10;

/** Quick-view & add-to-cart modal with gallery thumbnails, variant picker, qty stepper and live total. */
@Component({
  selector: 'sc-quick-add-dialog',
  imports: [RouterLink, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.product(); as p) {
      <div
        class="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'Choose options for ' + p.name_en"
        (keydown.escape)="store.close()"
      >
        <div class="absolute inset-0 bg-black/50" (click)="store.close()"></div>
        <div
          class="relative max-h-[88vh] w-full max-w-xl overflow-auto rounded-t-xl bg-white p-5 sm:rounded-xl"
        >
          <button
            type="button"
            class="absolute right-4 top-3 text-2xl leading-none text-muted hover:text-ink"
            aria-label="Close"
            (click)="store.close()"
          >
            ×
          </button>

          <div class="grid gap-4 sm:grid-cols-[200px_1fr]">
            <!-- Gallery + thumbnails -->
            <div>
              <div class="aspect-square overflow-hidden rounded-lg bg-brand-50">
                <img
                  [src]="activeImageUrl()"
                  [alt]="i18n.pick(p.name_en, p.name_bn)"
                  class="h-full w-full object-cover"
                />
              </div>
              @if (p.images.length > 1) {
                <div class="mt-2 flex gap-1.5 overflow-x-auto">
                  @for (im of p.images; track im.id; let i = $index) {
                    <button
                      type="button"
                      class="h-12 w-12 shrink-0 overflow-hidden rounded border-2"
                      [class]="i === activeImage() ? 'border-brand-500' : 'border-transparent'"
                      [attr.aria-label]="'Show image ' + (i + 1)"
                      (click)="activeImage.set(i)"
                    >
                      <img [src]="im.url" alt="" class="h-full w-full object-cover" loading="lazy" />
                    </button>
                  }
                </div>
              }
            </div>

            <!-- Details & selectors -->
            <div class="min-w-0">
              <h2 class="pr-6 text-base font-bold leading-snug sm:text-lg">
                {{ i18n.pick(p.name_en, p.name_bn) }}
              </h2>
              <p class="mt-1 text-xl font-bold text-brand-600">
                {{ unitPrice() | taka }}
                <span class="text-xs font-normal text-muted">/{{ p.unit || 'pcs' }}</span>
              </p>
              <a
                [routerLink]="['/product', p.slug]"
                class="text-xs font-semibold text-brand-600 underline"
                (click)="store.close()"
                >View full details</a
              >

              @for (attr of p.attributes; track attr.id) {
                <fieldset class="mt-3">
                  <legend class="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                    {{ attr.name_en }}
                  </legend>
                  <div class="flex flex-wrap gap-1.5">
                    @for (v of attr.values; track v.id) {
                      @let on = selection()[attr.id] === v.id;
                      @let available = isAvailable(attr.id, v.id);
                      <button
                        type="button"
                        class="min-w-10 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition"
                        [class]="
                          on
                            ? 'border-brand-500 bg-brand-500 text-white'
                            : available
                              ? 'border-line hover:border-brand-400'
                              : 'border-dashed border-line text-gray-400 line-through'
                        "
                        [attr.aria-pressed]="on"
                        [attr.aria-label]="v.label_en + (available ? '' : ' (out of stock)')"
                        (click)="choose(attr.id, v.id)"
                      >
                        @if (v.color_hex) {
                          <span
                            class="mr-1 inline-block h-3 w-3 rounded-full border border-line align-middle"
                            [style.background]="v.color_hex"
                            aria-hidden="true"
                          ></span>
                        }
                        {{ v.label_en }}
                      </button>
                    }
                  </div>
                </fieldset>
              }

              <!-- Quantity stepper -->
              <div class="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-bold uppercase text-muted">{{ 'product.qty' | t }}</span>
                  <div class="flex items-center rounded-md border border-line">
                    <button
                      type="button"
                      class="px-2.5 py-1 text-base disabled:opacity-40"
                      [disabled]="qty() <= 1"
                      aria-label="Decrease quantity"
                      (click)="changeQty(-1)"
                    >
                      −
                    </button>
                    <span class="min-w-8 text-center text-sm font-semibold" aria-live="polite">{{
                      qty()
                    }}</span>
                    <button
                      type="button"
                      class="px-2.5 py-1 text-base disabled:opacity-40"
                      [disabled]="qty() >= maxQty()"
                      aria-label="Increase quantity"
                      (click)="changeQty(1)"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div class="text-right">
                  <span class="block text-[11px] text-muted">{{ 'product.totalPrice' | t }}</span>
                  <span class="text-base font-bold text-brand-600">{{ totalPrice() | taka }}</span>
                </div>
              </div>

              @if (variant() && !variant()!.in_stock) {
                <p class="field-error mt-2" role="alert">{{ 'product.outOfStock' | t }}</p>
              }

              <div class="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="btn-outline py-2.5 text-sm"
                  [disabled]="!canAdd() || cart.busy()"
                  (click)="add(false)"
                >
                  {{ variant() ? ('product.addToCart' | t) : 'Select options' }}
                </button>
                <button
                  type="button"
                  class="btn-primary py-2.5 text-sm"
                  [disabled]="!canAdd() || cart.busy()"
                  (click)="add(true)"
                >
                  {{ 'product.buyNow' | t }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class QuickAddDialogComponent {
  protected readonly store = inject(QuickAddStore);
  protected readonly cart = inject(CartStore);
  protected readonly i18n = inject(I18nStore);
  private readonly router = inject(Router);
  protected readonly placeholder = PLACEHOLDER_IMAGE;

  protected readonly selection = linkedSignal<Selection>(() => {
    const p = this.store.product();
    return p ? initialSelection(p.attributes, p.variants) : {};
  });
  protected readonly activeImage = linkedSignal(() => (this.store.product() ? 0 : 0));
  protected readonly qty = linkedSignal(() => (this.store.product() ? 1 : 1));

  protected readonly variant = computed(() => {
    const p = this.store.product();
    return p ? matchVariant(p.attributes, p.variants, this.selection()) : null;
  });
  protected readonly unitPrice = computed(
    () => this.variant()?.price ?? this.store.product()?.price_min ?? '0',
  );
  protected readonly totalPrice = computed(() => (Number(this.unitPrice()) || 0) * this.qty());
  protected readonly maxQty = computed(() =>
    Math.min(MAX_QTY, this.variant()?.available ?? MAX_QTY),
  );
  protected readonly canAdd = computed(() => this.variant()?.in_stock === true);
  protected readonly activeImageUrl = computed(() => {
    const p = this.store.product();
    return p?.images[this.activeImage()]?.url || p?.images[0]?.url || this.placeholder;
  });

  protected isAvailable(attributeId: number, valueId: number): boolean {
    const p = this.store.product();
    return p ? isValueAvailable(attributeId, valueId, p.variants, this.selection()) : false;
  }

  protected choose(attributeId: number, valueId: number): void {
    this.selection.update((s) => ({ ...s, [attributeId]: valueId }));
    this.qty.set(1);
  }

  protected changeQty(delta: number): void {
    this.qty.update((q) => Math.max(1, Math.min(this.maxQty(), q + delta)));
  }

  protected async add(buyNow: boolean): Promise<void> {
    const v = this.variant();
    if (!v?.in_stock) return;
    const ok = await this.cart.add(v.id, this.qty());
    if (ok) {
      this.store.close();
      if (buyNow) {
        this.cart.drawerOpen.set(false);
        void this.router.navigate(['/checkout']);
      }
    }
  }
}
