import { ChangeDetectionStrategy, Component, HostListener, computed, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CartStore } from '../core/cart.store';
import { TakaPipe } from '../core/format';
import {
  Selection,
  initialSelection,
  isValueAvailable,
  matchVariant,
} from '../features/product/variant-picker';
import { FocusTrapDirective } from './focus-trap';
import { PLACEHOLDER_IMAGE } from './product-card';
import { QuickAddStore } from './quick-add.store';

/** Bottom sheet (mobile) / dialog (desktop) to choose a variant before a quick add-to-cart. */
@Component({
  selector: 'sc-quick-add-dialog',
  imports: [RouterLink, TakaPipe, FocusTrapDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.product(); as p) {
      <div
        class="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'Choose options for ' + p.name_en"
      >
        <div class="absolute inset-0 bg-black/50" (click)="store.close()"></div>
        <div
          scFocusTrap
          class="relative max-h-[85vh] w-full max-w-md overflow-auto rounded-t-xl bg-white p-5 sm:rounded-xl"
        >
          <div class="mb-4 flex gap-3">
            <img
              [src]="p.images[0]?.url || placeholder"
              [alt]="p.name_en"
              class="h-24 w-18 shrink-0 rounded object-cover"
            />
            <div class="min-w-0 flex-1">
              <h2 class="line-clamp-2 font-bold">{{ p.name_en }}</h2>
              <p class="mt-1 text-lg font-bold text-brand-600">
                {{ variant()?.price ?? p.price_min | taka }}
              </p>
              <a
                [routerLink]="['/product', p.slug]"
                class="text-xs font-semibold text-brand-600 underline"
                (click)="store.close()"
                >View full details</a
              >
            </div>
            <button
              class="self-start text-2xl leading-none"
              aria-label="Close"
              (click)="store.close()"
            >
              ×
            </button>
          </div>

          @for (attr of p.attributes; track attr.id) {
            <fieldset class="mt-4">
              <legend class="mb-2 text-sm font-bold">{{ attr.name_en }}</legend>
              <div class="flex flex-wrap gap-2">
                @for (v of attr.values; track v.id) {
                  @let on = selection()[attr.id] === v.id;
                  @let available = isAvailable(attr.id, v.id);
                  <button
                    type="button"
                    class="min-w-12 rounded-md border px-3 py-2 text-sm font-semibold transition"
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

          @if (variant() && !variant()!.in_stock) {
            <p class="field-error mt-3" role="alert">This option is out of stock.</p>
          }
          <button
            class="btn-primary mt-5 w-full py-3"
            [disabled]="!canAdd() || cart.busy()"
            (click)="add()"
          >
            {{ variant() ? 'Add to cart' : 'Select options' }}
          </button>
        </div>
      </div>
    }
  `,
})
export class QuickAddDialogComponent {
  protected readonly store = inject(QuickAddStore);
  protected readonly cart = inject(CartStore);
  protected readonly placeholder = PLACEHOLDER_IMAGE;

  protected readonly selection = linkedSignal<Selection>(() => {
    const p = this.store.product();
    return p ? initialSelection(p.attributes, p.variants) : {};
  });
  protected readonly variant = computed(() => {
    const p = this.store.product();
    return p ? matchVariant(p.attributes, p.variants, this.selection()) : null;
  });
  protected readonly canAdd = computed(() => this.variant()?.in_stock === true);

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.store.product()) this.store.close();
  }

  protected isAvailable(attributeId: number, valueId: number): boolean {
    const p = this.store.product();
    return p ? isValueAvailable(attributeId, valueId, p.variants, this.selection()) : false;
  }

  protected choose(attributeId: number, valueId: number): void {
    this.selection.update((s) => ({ ...s, [attributeId]: valueId }));
  }

  protected add(): void {
    const v = this.variant();
    if (v?.in_stock) void this.store.addVariant(v.id);
  }
}
