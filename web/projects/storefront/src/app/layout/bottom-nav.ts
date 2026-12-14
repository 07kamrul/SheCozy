import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthStore } from '../core/auth.store';
import { CartStore } from '../core/cart.store';

/** Mobile-only bottom navigation (the reference site's primary mobile pattern). */
@Component({
  selector: 'sc-bottom-nav',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] text-[11px] lg:hidden"
      aria-label="Quick navigation"
    >
      <a
        routerLink="/"
        routerLinkActive="text-brand-600"
        [routerLinkActiveOptions]="{ exact: true }"
        class="flex flex-col items-center gap-0.5 py-2"
      >
        <span class="text-lg" aria-hidden="true">🏠</span>Home
      </a>
      <a
        routerLink="/shop"
        routerLinkActive="text-brand-600"
        class="flex flex-col items-center gap-0.5 py-2"
      >
        <span class="text-lg" aria-hidden="true">🛍️</span>Shop
      </a>
      <button
        class="relative flex flex-col items-center gap-0.5 py-2"
        (click)="cart.drawerOpen.set(true)"
      >
        <span class="text-lg" aria-hidden="true">🛒</span>Cart
        @if (cart.count() > 0) {
          <span
            class="absolute right-[28%] top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white"
            >{{ cart.count() }}</span
          >
        }
      </button>
      <a
        [routerLink]="auth.isLoggedIn() ? '/account' : '/login'"
        routerLinkActive="text-brand-600"
        class="flex flex-col items-center gap-0.5 py-2"
      >
        <span class="text-lg" aria-hidden="true">👤</span>Account
      </a>
    </nav>
  `,
})
export class BottomNavComponent {
  protected readonly auth = inject(AuthStore);
  protected readonly cart = inject(CartStore);
}
