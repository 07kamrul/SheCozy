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
        <div class="absolute inset-0 bg-plum/50 backdrop-blur-[2px]" (click)="store.close()"></div>
        <div
          class="relative max-h-[92dvh] w-full max-w-3xl overflow-y-auto overscroll-contain rounded-t-3xl border border-line/60 bg-white shadow-xl sm:rounded-3xl"
        >
          <button
            type="button"
            class="icon-btn absolute right-3 top-3 z-10 size-9 bg-white/90 shadow-sm"
            [attr.aria-label]="'common.close' | t"
            (click)="store.close()"
          >
            <sc-icon name="x" class="size-5" />
          </button>

          <div class="grid gap-6 p-5 sm:grid-cols-2 sm:p-7">
            <!-- Left: vertical 60px thumbnails + 4:5 portrait photo -->
            <div class="flex flex-col-reverse gap-3 sm:flex-row">
              @if (photos().length > 1) {
                <div
                  class="no-scrollbar flex gap-2 overflow-x-auto sm:max-h-[360px] sm:w-[68px] sm:shrink-0 sm:flex-col sm:overflow-y-auto"
                >
                  @for (image of photos(); track image.id; let i = $index) {
                    <button
                      type="button"
                      class="size-[60px] shrink-0 overflow-hidden rounded-xl border-2 transition"
                      [class]="
                        i === active()
                          ? 'border-brand-500 shadow-xs'
                          : 'border-line/60 hover:border-brand-300'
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
              <div class="relative aspect-[4/5] flex-1 overflow-hidden rounded-2xl bg-brand-50">
                <img [src]="photo().url" [alt]="name()" class="size-full object-cover" />
              </div>
            </div>

            <!-- Right: Title, Price, Variants, Quantity, Total Price, Add to cart -->
            <div class="min-w-0 space-y-4">
              <div class="pr-8">
                <h2 class="font-serif text-2xl font-semibold leading-snug text-plum">
                  {{ name() }}
                </h2>
                <a
                  [routerLink]="['/product', p.slug]"
                  class="mt-1 inline-block text-xs font-semibold text-brand-500 hover:underline underline-offset-4"
                  (click)="store.close()"
                  >{{ 'option.details' | t }}</a
                >
              </div>
              <hr class="border-line/50" />
              <div class="flex items-baseline gap-2">
                <span class="text-xs font-medium text-muted">{{
                  i18n.locale() === 'bn' ? 'দাম:' : 'Price:'
                }}</span>
                <span class="text-2xl font-bold text-brand-500 tabular-nums">{{
                  unitPrice() | taka
                }}</span>
                <span class="text-xs text-muted">/ {{ unitKey(p.unit) | t }}</span>
              </div>
              <hr class="border-line/50" />

              <sc-option-picker
                [attributes]="p.attributes"
                [variants]="p.variants"
                [selection]="selection()"
                (chosen)="choose($event)"
              />
              @if (variant() && !variant()!.in_stock) {
                <p class="text-sm font-semibold text-error" role="alert">
                  {{ 'product.outOfStock' | t }}
                </p>
              }

              <div class="flex items-center gap-4">
                <span class="text-xs font-medium text-muted">{{
                  i18n.locale() === 'bn' ? 'পরিমাণ:' : 'Quantity:'
                }}</span>
                <sc-qty-stepper
                  [qty]="qty()"
                  [max]="variant()?.available ?? most"
                  (qtyChange)="qty.set($event)"
                />
                @if (variant(); as chosen) {
                  <span class="text-xs text-muted"
                    >({{ chosen.available }}
                    {{ i18n.locale() === 'bn' ? 'স্টকে আছে' : 'available' }})</span
                  >
                }
              </div>

              <hr class="border-line/50" />
              <div class="flex items-baseline gap-3">
                <span class="text-xs font-medium text-muted">{{ 'product.totalPrice' | t }}:</span>
                <span class="text-xl font-bold text-brand-500 tabular-nums">{{
                  totalPrice() | taka
                }}</span>
              </div>

              <div class="flex gap-2.5 pt-1">
                <button
                  type="button"
                  class="btn-primary flex-1"
                  [disabled]="!canAdd() || cart.busy()"
                  (click)="add(false)"
                >
                  <sc-icon name="shopping-bag" class="size-4" />
                  {{ (variant() ? 'product.addToCart' : 'option.choose') | t }}
                </button>
                <button
                  type="button"
                  class="btn-outline px-5"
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
  protected readonly i18n = inject(I18nStore);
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
