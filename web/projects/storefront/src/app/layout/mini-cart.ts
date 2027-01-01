import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PLACEHOLDER_IMAGE } from '../core/brand';
import { CartStore } from '../core/cart.store';
import { TakaPipe } from '../core/format';
import { TPipe } from '../core/t.pipe';

const PREVIEW_LINES = 4;

/**
 * Desktop (lg+) hover preview of the cart (D5). Pure CSS: shown while the parent `group/cart`
 * is hovered or focused; the cart button itself still opens the drawer.
 */
@Component({
  selector: 'sc-mini-cart',
  imports: [RouterLink, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="invisible absolute right-0 top-full z-50 mt-2 hidden w-80 overflow-hidden rounded-2xl border border-line/70 bg-white text-ink opacity-0 shadow-xl transition duration-200 lg:block lg:group-hover/cart:visible lg:group-hover/cart:opacity-100 lg:group-focus-within/cart:visible lg:group-focus-within/cart:opacity-100"
    >
      @if (store.isEmpty()) {
        <p class="p-6 text-center text-sm text-muted">{{ 'cart.empty' | t }}</p>
      } @else {
        @let c = store.cart()!;
        <ul class="max-h-80 divide-y divide-line/50 overflow-y-auto">
          @for (line of lines(); track line.id) {
            <li class="flex gap-3 p-3.5">
              <img
                [src]="line.image_url || placeholder"
                [alt]="line.product_name"
                class="h-16 w-12 shrink-0 rounded-xl bg-brand-50 object-cover"
                loading="lazy"
              />
              <div class="min-w-0 flex-1 text-sm">
                <a
                  [routerLink]="['/product', line.product_slug]"
                  class="line-clamp-1 font-semibold text-plum hover:text-brand-500"
                  >{{ line.product_name }}</a
                >
                <p class="text-xs text-muted">{{ line.variant_label }} × {{ line.qty }}</p>
                <p class="font-bold text-brand-500 tabular-nums">{{ line.line_total | taka }}</p>
              </div>
            </li>
          }
        </ul>
        @if (c.items.length > lines().length) {
          <p class="px-3.5 pb-2 text-xs text-muted">
            {{ 'cart.moreItems' | t: { count: c.items.length - lines().length } }}
          </p>
        }
        <div class="space-y-3 border-t border-line/60 bg-brand-50/70 p-4">
          <div class="flex justify-between text-sm">
            <span class="text-muted">{{ 'cart.subtotal' | t }}</span
            ><span class="font-bold text-plum tabular-nums">{{ c.subtotal | taka }}</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <a routerLink="/cart" class="btn-outline">{{ 'cart.view' | t }}</a>
            <a routerLink="/checkout" class="btn-primary">{{ 'cart.checkout' | t }}</a>
          </div>
        </div>
      }
    </div>
  `,
})
export class MiniCartComponent {
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly store = inject(CartStore);
  protected readonly lines = computed(() =>
    (this.store.cart()?.items ?? []).slice(0, PREVIEW_LINES),
  );
}
