import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthStore } from '../core/auth.store';
import { CartStore } from '../core/cart.store';
import { NotificationsStore } from '../core/notifications.store';
import { TPipe } from '../core/t.pipe';

const BADGE =
  'absolute right-[24%] top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white';

/** Mobile-only bottom navigation: Home · Categories · Cart · Notifications · Account. */
@Component({
  selector: 'sc-bottom-nav',
  imports: [RouterLink, RouterLinkActive, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] text-[11px] lg:hidden"
      aria-label="Quick navigation"
    >
      <a
        routerLink="/"
        routerLinkActive="text-brand-600"
        [routerLinkActiveOptions]="{ exact: true }"
        class="flex flex-col items-center gap-0.5 py-2"
      >
        <span class="text-lg" aria-hidden="true">🏠</span>{{ 'nav.home' | t }}
      </a>
      <a
        routerLink="/categories"
        routerLinkActive="text-brand-600"
        class="flex flex-col items-center gap-0.5 py-2"
      >
        <span class="text-lg" aria-hidden="true">🗂️</span>{{ 'nav.categories' | t }}
      </a>
      <button
        type="button"
        class="relative flex flex-col items-center justify-end gap-0.5 pb-2 pt-1"
        [attr.aria-label]="'Cart, ' + cart.count() + ' items'"
        (click)="cart.drawerOpen.set(true)"
      >
        <span
          class="-mt-5 flex h-11 w-11 items-center justify-center rounded-full border-4 border-white bg-brand-500 text-lg text-white shadow-md"
          aria-hidden="true"
        >
          🛍️
        </span>
        <span class="font-semibold text-brand-600">{{ 'nav.cart' | t }} ({{ cart.count() }})</span>
      </button>
      @if (auth.isLoggedIn()) {
        <a
          routerLink="/notifications"
          routerLinkActive="text-brand-600"
          class="relative flex flex-col items-center gap-0.5 py-2"
          [attr.aria-label]="'Notifications, ' + notifications.unread() + ' unread'"
        >
          <span class="text-lg" aria-hidden="true">🔔</span>{{ 'nav.alerts' | t }}
          @if (notifications.unread() > 0) {
            <span [class]="badge" aria-hidden="true">{{
              notifications.unread() > 99 ? '99+' : notifications.unread()
            }}</span>
          }
        </a>
      } @else {
        <a
          routerLink="/login"
          [queryParams]="{ returnUrl: '/notifications' }"
          class="flex flex-col items-center gap-0.5 py-2"
          aria-label="Notifications (sign in)"
        >
          <span class="text-lg" aria-hidden="true">🔔</span>{{ 'nav.alerts' | t }}
        </a>
      }
      <a
        [routerLink]="auth.isLoggedIn() ? '/account' : '/login'"
        routerLinkActive="text-brand-600"
        class="flex flex-col items-center gap-0.5 py-2"
      >
        <span class="text-lg" aria-hidden="true">👤</span>{{ 'nav.account' | t }}
      </a>
    </nav>
  `,
})
export class BottomNavComponent {
  protected readonly auth = inject(AuthStore);
  protected readonly cart = inject(CartStore);
  protected readonly notifications = inject(NotificationsStore);
  protected readonly badge = BADGE;
}
