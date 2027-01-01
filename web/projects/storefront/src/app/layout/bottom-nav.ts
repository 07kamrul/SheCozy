import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthStore } from '../core/auth.store';
import { CartStore } from '../core/cart.store';
import { NotificationsStore } from '../core/notifications.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';

const ITEM = 'group flex flex-col items-center gap-0.5 py-1.5 text-[#555555] aria-[current=page]:text-bs-pink';
const PILL = 'relative flex h-6 w-10 items-center justify-center rounded-full transition';
const BADGE =
  'absolute -top-1 right-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-bs-util px-1 text-[10px] font-bold text-white';

/** Bottom bar of phones and tablets: Home, Categories, elevated center Cart circle, Notifications, Account. */
@Component({
  selector: 'sc-bottom-nav',
  imports: [IconComponent, RouterLink, RouterLinkActive, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[#e5e7eb] bg-white pb-[env(safe-area-inset-bottom)] text-[11px] font-medium shadow-lg lg:hidden"
      [attr.aria-label]="'nav.label' | t"
    >
      <a
        routerLink="/"
        routerLinkActive
        ariaCurrentWhenActive="page"
        [routerLinkActiveOptions]="{ exact: true }"
        [class]="item"
      >
        <span [class]="pill"><sc-icon name="house" class="size-5" /></span>{{ 'nav.home' | t }}
      </a>
      <a routerLink="/categories" routerLinkActive ariaCurrentWhenActive="page" [class]="item">
        <span [class]="pill"><sc-icon name="layout-grid" class="size-5" /></span
        >{{ 'nav.categories' | t }}
      </a>
      <a routerLink="/cart" routerLinkActive ariaCurrentWhenActive="page" [class]="item">
        <span
          class="-mt-[26px] flex size-10 items-center justify-center rounded-full border-4 border-white bg-bs-pink text-white shadow-[0_-5px_10px_rgba(0,0,0,0.15)]"
        >
          <sc-icon name="shopping-bag" class="size-5" />
        </span>
        <span class="mt-0.5 font-semibold text-ink">
          {{ 'nav.cart' | t }} ({{ cart.count() }})
        </span>
      </a>
      @if (auth.isLoggedIn()) {
        <a routerLink="/notifications" routerLinkActive ariaCurrentWhenActive="page" [class]="item">
          <span [class]="pill">
            <sc-icon name="bell" class="size-5" />
            @if (notifications.unread() > 0) {
              <span [class]="badge" aria-hidden="true">{{
                notifications.unread() > 99 ? '99+' : notifications.unread()
              }}</span>
            }
          </span>
          <span
            >{{ 'nav.alerts' | t }}
            @if (notifications.unread() > 0) {
              <span class="sr-only">{{ 'nav.unread' | t: { count: notifications.unread() } }}</span>
            }
          </span>
        </a>
      } @else {
        <a routerLink="/login" [queryParams]="{ returnUrl: '/notifications' }" [class]="item">
          <span [class]="pill"><sc-icon name="bell" class="size-5" /></span>{{ 'nav.alerts' | t }}
        </a>
      }
      <a
        [routerLink]="auth.isLoggedIn() ? '/account' : '/login'"
        routerLinkActive
        ariaCurrentWhenActive="page"
        [class]="item"
      >
        <span
          class="flex size-5 items-center justify-center rounded-full bg-[#e5e7eb] text-[#555555]"
        >
          <sc-icon name="user-round" class="size-3.5" />
        </span>
        {{ 'nav.account' | t }}
      </a>
    </nav>
  `,
})
export class BottomNavComponent {
  protected readonly auth = inject(AuthStore);
  protected readonly cart = inject(CartStore);
  protected readonly notifications = inject(NotificationsStore);
  protected readonly item = ITEM;
  protected readonly pill = PILL;
  protected readonly badge = BADGE;
}
