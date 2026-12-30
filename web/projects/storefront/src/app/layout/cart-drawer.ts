import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PLACEHOLDER_IMAGE } from '../core/brand';
import { CartStore } from '../core/cart.store';
import { TakaPipe } from '../core/format';
import { TPipe } from '../core/t.pipe';
import { DialogDirective } from '../shared/dialog.directive';
import { FreeDeliveryNoteComponent } from '../shared/free-delivery-note';
import { IconComponent } from '../shared/icon';
import { QtyStepperComponent } from '../shared/qty-stepper';

@Component({
  selector: 'sc-cart-drawer',
  imports: [
    DialogDirective,
    FreeDeliveryNoteComponent,
    IconComponent,
    QtyStepperComponent,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.drawerOpen()) {
      <div
        class="fixed inset-0 z-50"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'cart.title' | t"
        (scDialog)="close()"
      >
        <div class="absolute inset-0 bg-ink/50" (click)="close()"></div>
        <aside
          class="absolute inset-y-0 right-0 flex w-[26rem] max-w-[92vw] flex-col rounded-l-2xl bg-white shadow-xl"
        >
          <div class="flex items-center justify-between py-3 pl-5 pr-2">
            <h2 class="text-2xl">{{ 'cart.title' | t }} ({{ store.count() }})</h2>
            <button
              type="button"
              class="icon-btn"
              [attr.aria-label]="'cart.close' | t"
              (click)="close()"
            >
              <sc-icon name="x" class="size-6" />
            </button>
          </div>

          @if (store.isEmpty()) {
            <div class="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
              <span
                class="flex size-20 items-center justify-center rounded-full bg-brand-50 text-brand-400"
              >
                <sc-icon name="shopping-bag" class="size-9" />
              </span>
              <p class="font-serif text-xl">{{ 'cart.empty' | t }}</p>
              <button type="button" class="btn-primary" (click)="close()">
                {{ 'cart.start' | t }}
              </button>
            </div>
          } @else {
            @let c = store.cart()!;
            <sc-free-delivery-note [cart]="c" class="mx-5 mb-2 block" />
            <ul class="flex-1 divide-y divide-line overflow-y-auto overscroll-contain px-5">
              @for (line of c.items; track line.id) {
                <li class="flex gap-4 py-4">
                  <img
                    [src]="line.image_url || placeholder"
                    [alt]="line.product_name"
                    class="h-24 w-18 shrink-0 rounded-md object-cover"
                    loading="lazy"
                  />
                  <div class="flex min-w-0 flex-1 flex-col">
                    <a
                      [routerLink]="['/product', line.product_slug]"
                      class="line-clamp-2 text-sm font-medium hover:text-brand-600"
                      (click)="close()"
                      >{{ line.product_name }}</a
                    >
                    <span class="text-xs text-muted">{{ line.variant_label }}</span>
                    @if (line.warning) {
                      <span class="text-xs font-semibold text-amber-800">{{ line.warning }}</span>
                    }
                    <div class="mt-auto flex items-center justify-between gap-2 pt-2">
                      <sc-qty-stepper
                        [qty]="line.qty"
                        [max]="line.available"
                        [disabled]="store.busy()"
                        (qtyChange)="store.setQty(line.id, $event)"
                      />
                      <span class="text-sm font-semibold">{{ line.line_total | taka }}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="icon-btn -mr-3 -mt-2 text-muted"
                    [disabled]="store.busy()"
                    [attr.aria-label]="'cart.remove' | t: { name: line.product_name }"
                    (click)="store.remove(line.id)"
                  >
                    <sc-icon name="x" class="size-4" />
                  </button>
                </li>
              }
            </ul>
            <div class="space-y-3 border-t border-line p-5">
              <div class="flex justify-between">
                <span>{{ 'cart.subtotal' | t }}</span><span class="font-semibold">{{
                  c.subtotal | taka
                }}</span>
              </div>
              @if (+c.discount > 0) {
                <div class="flex justify-between text-green-800">
                  <span>{{ 'cart.discount' | t }}</span><span>−{{ c.discount | taka }}</span>
                </div>
              }
              <p class="text-xs text-muted">{{ 'cart.deliveryLater' | t }}</p>
              <div class="grid grid-cols-2 gap-2">
                <a routerLink="/cart" class="btn-outline" (click)="close()">{{
                  'cart.view' | t
                }}</a>
                <a routerLink="/checkout" class="btn-primary" (click)="close()">{{
                  'cart.checkout' | t
                }}</a>
              </div>
            </div>
          }
        </aside>
      </div>
    }
  `,
})
export class CartDrawerComponent {
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly store = inject(CartStore);

  protected close(): void {
    this.store.drawerOpen.set(false);
  }
}
