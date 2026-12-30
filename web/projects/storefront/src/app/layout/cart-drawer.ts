import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PLACEHOLDER_IMAGE } from '../core/brand';
import { CartStore } from '../core/cart.store';
import { TakaPipe } from '../core/format';
import { TPipe } from '../core/t.pipe';

export const FREE_SHIPPING_THRESHOLD = 3000;

@Component({
  selector: 'sc-cart-drawer',
  imports: [RouterLink, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.drawerOpen()) {
      <div
        class="fixed inset-0 z-50"
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        (keydown.escape)="close()"
      >
        <div class="absolute inset-0 bg-black/40" (click)="close()"></div>
        <aside
          class="absolute inset-y-0 right-0 flex w-96 max-w-[92vw] flex-col bg-white shadow-xl"
        >
          <div class="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 class="text-lg font-bold">Your cart ({{ store.count() }})</h2>
            <button class="p-1 text-2xl leading-none" aria-label="Close cart" (click)="close()">
              ×
            </button>
          </div>

          @if (store.isEmpty()) {
            <div class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <div class="text-5xl" aria-hidden="true">🛍️</div>
              <p class="font-semibold">Your cart is empty</p>
              <button class="btn-primary" (click)="close()">Start shopping</button>
            </div>
          } @else {
            @let c = store.cart()!;
            @if (remaining() > 0) {
              <div class="bg-brand-50 px-4 py-2 text-center text-xs text-brand-700">
                Add <b>{{ remaining() | taka }}</b> more for free delivery
              </div>
            } @else {
              <div class="bg-green-50 px-4 py-2 text-center text-xs font-semibold text-green-700">
                🎉 You've unlocked free delivery
              </div>
            }
            <ul class="flex-1 divide-y divide-line overflow-y-auto">
              @for (line of c.items; track line.id) {
                <li class="flex gap-3 p-4">
                  <img
                    [src]="line.image_url || placeholder"
                    [alt]="line.product_name"
                    class="h-20 w-16 shrink-0 rounded object-cover"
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
                      <span class="text-xs text-amber-600">{{ line.warning }}</span>
                    }
                    <div class="mt-auto flex items-center justify-between pt-2">
                      <div class="flex items-center rounded border border-line">
                        <button
                          class="px-2.5 py-1 disabled:opacity-40"
                          [disabled]="store.busy() || line.qty <= 1"
                          (click)="store.setQty(line.id, line.qty - 1)"
                          aria-label="Decrease quantity"
                        >
                          −
                        </button>
                        <span class="min-w-7 text-center text-sm">{{ line.qty }}</span>
                        <button
                          class="px-2.5 py-1 disabled:opacity-40"
                          [disabled]="store.busy() || line.qty >= line.available"
                          (click)="store.setQty(line.id, line.qty + 1)"
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>
                      <span class="text-sm font-semibold">{{ line.line_total | taka }}</span>
                    </div>
                  </div>
                  <button
                    class="self-start p-1 text-muted hover:text-red-600"
                    [disabled]="store.busy()"
                    (click)="store.remove(line.id)"
                    aria-label="Remove item"
                  >
                    ✕
                  </button>
                </li>
              }
            </ul>
            <div class="space-y-3 border-t border-line p-4">
              <div class="flex justify-between text-sm">
                <span>Subtotal</span><span class="font-semibold">{{ c.subtotal | taka }}</span>
              </div>
              @if (+c.discount > 0) {
                <div class="flex justify-between text-sm text-green-700">
                  <span>Discount</span><span>−{{ c.discount | taka }}</span>
                </div>
              }
              <p class="text-xs text-muted">Delivery charge is calculated at checkout.</p>
              <div class="grid grid-cols-2 gap-2">
                <a routerLink="/cart" class="btn-outline" (click)="close()">View cart</a>
                <a routerLink="/checkout" class="btn-primary" (click)="close()">{{ 'cart.checkout' | t }}</a>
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
  protected readonly remaining = computed(() => {
    const subtotal =
      Number(this.store.cart()?.subtotal ?? 0) - Number(this.store.cart()?.discount ?? 0);
    return Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  });

  protected close(): void {
    this.store.drawerOpen.set(false);
  }
}
