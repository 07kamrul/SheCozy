import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PLACEHOLDER_IMAGE } from '../core/brand';
import { CartStore } from '../core/cart.store';
import { NumPipe, TakaPipe } from '../core/format';
import { I18nStore } from '../core/i18n.store';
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
    NumPipe,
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
        <div class="absolute inset-0 bg-plum/45 backdrop-blur-[2px]" (click)="close()"></div>
        <aside
          class="absolute inset-y-0 right-0 flex w-[27rem] max-w-[92vw] flex-col rounded-l-3xl border-l border-line/60 bg-white shadow-xl"
        >
          <div class="flex items-center justify-between border-b border-line/50 py-4 pl-6 pr-3">
            <h2 class="font-serif text-2xl font-semibold text-plum">
              {{ 'cart.title' | t }}
              <span class="font-sans text-sm font-medium text-muted">({{ store.count() | num }})</span>
            </h2>
            <button
              type="button"
              class="icon-btn"
              [attr.aria-label]="'cart.close' | t"
              (click)="close()"
            >
              <sc-icon name="x" class="size-5" />
            </button>
          </div>

          @if (store.isEmpty()) {
            <div class="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
              <span
                class="flex size-20 items-center justify-center rounded-full bg-brand-100 text-brand-500"
              >
                <sc-icon name="shopping-bag" class="size-9" />
              </span>
              <p class="font-serif text-xl text-plum">{{ 'cart.empty' | t }}</p>
              <button type="button" class="btn-primary px-8" (click)="close()">
                {{ 'cart.start' | t }}
              </button>
            </div>
          } @else {
            @let c = store.cart()!;
            <sc-free-delivery-note [cart]="c" class="mx-6 mt-4 mb-1 block" />
            <ul class="flex-1 divide-y divide-line/50 overflow-y-auto overscroll-contain px-6">
              @for (line of c.items; track line.id) {
                @let product = i18n.pick(line.product_name, line.product_name_bn);
                <li class="flex gap-4 py-4">
                  <img
                    [src]="line.image_url || placeholder"
                    [alt]="product"
                    class="h-24 w-20 shrink-0 rounded-xl bg-brand-50 object-cover"
                    loading="lazy"
                  />
                  <div class="flex min-w-0 flex-1 flex-col">
                    <a
                      [routerLink]="['/product', line.product_slug]"
                      class="line-clamp-2 text-sm font-semibold text-ink transition hover:text-brand-500"
                      (click)="close()"
                      >{{ product }}</a
                    >
                    <span class="mt-0.5 text-xs text-muted">{{
                      i18n.pick(line.variant_label, line.variant_label_bn)
                    }}</span>
                    @if (line.warning) {
                      <span class="mt-0.5 text-xs font-semibold text-warning">{{
                        i18n.pick(line.warning, line.warning_bn)
                      }}</span>
                    }
                    <div class="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2.5">
                      <sc-qty-stepper
                        [qty]="line.qty"
                        [max]="line.available"
                        [disabled]="store.busy()"
                        (qtyChange)="store.setQty(line.id, $event)"
                      />
                      <span class="ml-auto text-sm font-bold text-brand-500 tabular-nums">{{
                        line.line_total | taka
                      }}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="icon-btn -mr-3 -mt-2 text-muted hover:text-brand-500"
                    [disabled]="store.busy()"
                    [attr.aria-label]="'cart.remove' | t: { name: product }"
                    (click)="store.remove(line.id)"
                  >
                    <sc-icon name="x" class="size-4" />
                  </button>
                </li>
              }
            </ul>
            <div class="space-y-3 border-t border-line/60 bg-brand-50/70 p-6">
              <div class="flex justify-between text-sm">
                <span class="text-muted">{{ 'cart.subtotal' | t }}</span><span
                  class="text-base font-bold text-plum tabular-nums"
                  >{{ c.subtotal | taka }}</span
                >
              </div>
              @if (+c.discount > 0) {
                <div class="flex justify-between text-sm font-medium text-success">
                  <span>{{ 'cart.discount' | t }}</span><span class="tabular-nums"
                    >−{{ c.discount | taka }}</span
                  >
                </div>
              }
              <p class="text-xs text-muted">{{ 'cart.deliveryLater' | t }}</p>
              <div class="grid grid-cols-2 gap-2.5 pt-1">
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
  protected readonly i18n = inject(I18nStore);
  protected readonly store = inject(CartStore);

  protected close(): void {
    this.store.drawerOpen.set(false);
  }
}
