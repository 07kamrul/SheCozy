import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ProductImage } from '../core/api.types';
import { PLACEHOLDER_IMAGE } from '../core/brand';
import { CartStore } from '../core/cart.store';
import { TakaPipe } from '../core/format';
import { I18nStore } from '../core/i18n.store';
import { TPipe } from '../core/t.pipe';
import {
  Selection,
  initialSelection,
  matchVariant,
  photosFor,
} from '../features/product/variant-picker';
import { DialogDirective } from './dialog.directive';
import { IconComponent } from './icon';
import { OptionChoice, OptionPickerComponent } from './option-picker';
import { MAX_QTY, QtyStepperComponent } from './qty-stepper';
import { QuickAddStore } from './quick-add.store';
import { unitKey } from './unit';

/** Choose size, colour and quantity without leaving the list. A sheet from below on phones. */
@Component({
  selector: 'sc-quick-add-dialog',
  imports: [
    DialogDirective,
    IconComponent,
    OptionPickerComponent,
    QtyStepperComponent,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.product(); as p) {
      <div
        class="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'option.dialog' | t: { name: name() }"
        (scDialog)="store.close()"
      >
        <div class="absolute inset-0 bg-ink/50" (click)="store.close()"></div>
        <div
          class="relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-2xl bg-white sm:rounded-2xl"
        >
          <button
            type="button"
            class="icon-btn absolute right-2 top-2 z-10 bg-white/90"
            [attr.aria-label]="'common.close' | t"
            (click)="store.close()"
          >
            <sc-icon name="x" class="size-6" />
          </button>

          <div
            class="grid grid-cols-[6.5rem_1fr] gap-x-4 gap-y-5 p-5 sm:grid-cols-[15rem_1fr] sm:gap-x-7 sm:p-6"
          >
            <div class="sm:row-span-2">
              <div class="aspect-[3/4] overflow-hidden rounded-xl bg-brand-50">
                <img [src]="photo().url" [alt]="name()" class="size-full object-cover" />
              </div>
              @if (photos().length > 1) {
                <div class="no-scrollbar mt-3 hidden gap-2 overflow-x-auto p-0.5 sm:flex">
                  @for (image of photos(); track image.id; let i = $index) {
                    <button
                      type="button"
                      class="h-16 w-12 shrink-0 overflow-hidden rounded-md border-2 transition"
                      [class]="
                        i === active()
                          ? 'border-brand-500'
                          : 'border-transparent hover:border-brand-200'
                      "
                      [attr.aria-label]="'option.photo' | t: { n: i + 1 }"
                      [attr.aria-pressed]="i === active()"
                      (click)="active.set(i)"
                    >
                      <img [src]="image.url" alt="" class="size-full object-cover" loading="lazy" />
                    </button>
                  }
                </div>
              }
            </div>

            <div class="min-w-0 pr-9">
              <h2 class="text-xl leading-snug sm:text-2xl">{{ name() }}</h2>
              <p class="mt-1.5 text-lg font-semibold text-brand-600">
                {{ unitPrice() | taka }}
                <span class="text-xs font-normal text-muted">/ {{ unitKey(p.unit) | t }}</span>
              </p>
              <a
                [routerLink]="['/product', p.slug]"
                class="mt-1 inline-block py-1 text-sm font-semibold text-brand-600 underline underline-offset-4"
                (click)="store.close()"
                >{{ 'option.details' | t }}</a
              >
            </div>

            <div class="col-span-2 min-w-0 space-y-5 sm:col-span-1">
              <sc-option-picker
                [attributes]="p.attributes"
                [variants]="p.variants"
                [selection]="selection()"
                (chosen)="choose($event)"
              />
              @if (variant() && !variant()!.in_stock) {
                <p class="text-sm font-semibold text-red-700" role="alert">
                  {{ 'product.outOfStock' | t }}
                </p>
              }
              <div class="flex items-center justify-between gap-3">
                <sc-qty-stepper
                  [qty]="qty()"
                  [max]="variant()?.available ?? most"
                  (qtyChange)="qty.set($event)"
                />
                <p class="text-right">
                  <span class="block text-xs text-muted">{{ 'product.totalPrice' | t }}</span>
                  <span class="text-lg font-semibold">{{ totalPrice() | taka }}</span>
                </p>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="btn-outline"
                  [disabled]="!canAdd() || cart.busy()"
                  (click)="add(false)"
                >
                  {{ (variant() ? 'product.addToCart' : 'option.choose') | t }}
                </button>
                <button
                  type="button"
                  class="btn-primary"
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
  private readonly i18n = inject(I18nStore);
  private readonly router = inject(Router);
  protected readonly store = inject(QuickAddStore);
  protected readonly cart = inject(CartStore);
  protected readonly most = MAX_QTY;
  protected readonly unitKey = unitKey;

  protected readonly name = computed(() => {
    const p = this.store.product();
    return p ? this.i18n.pick(p.name_en, p.name_bn) : '';
  });
  protected readonly selection = linkedSignal<Selection>(() => {
    const p = this.store.product();
    return p ? initialSelection(p.attributes, p.variants) : {};
  });
  protected readonly variant = computed(() => {
    const p = this.store.product();
    return p ? matchVariant(p.attributes, p.variants, this.selection()) : null;
  });
  /** Photos of the chosen colour come first, so choosing one also shows it. */
  protected readonly photos = computed<Pick<ProductImage, 'id' | 'url'>[]>(() => {
    const images = photosFor(this.store.product()?.images ?? [], this.selection());
    return images.length ? images : [{ id: 0, url: PLACEHOLDER_IMAGE }];
  });
  protected readonly active = linkedSignal({ source: this.photos, computation: () => 0 });
  protected readonly photo = computed(() => this.photos()[this.active()] ?? this.photos()[0]);
  protected readonly qty = linkedSignal({ source: this.selection, computation: () => 1 });
  protected readonly unitPrice = computed(
    () => this.variant()?.price ?? this.store.product()?.price_min ?? '0',
  );
  protected readonly totalPrice = computed(() => (Number(this.unitPrice()) || 0) * this.qty());
  protected readonly canAdd = computed(() => this.variant()?.in_stock === true);

  protected choose({ attributeId, valueId }: OptionChoice): void {
    this.selection.update((selection) => ({ ...selection, [attributeId]: valueId }));
  }

  protected async add(buyNow: boolean): Promise<void> {
    const variant = this.variant();
    if (!variant?.in_stock || !(await this.cart.add(variant.id, this.qty()))) return;
    this.store.close();
    if (!buyNow) return;
    this.cart.drawerOpen.set(false);
    void this.router.navigate(['/checkout']);
  }
}
