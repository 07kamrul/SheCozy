import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthStore } from '../core/auth.store';
import { CartStore } from '../core/cart.store';
import { NotificationsStore } from '../core/notifications.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';

const ITEM = 'group flex flex-col items-center gap-0.5 py-1.5 aria-[current=page]:text-brand-600';
/** Soft pill behind the icon of the page you are on. */
const PILL =
  'relative flex h-7 w-14 items-center justify-center rounded-full transition group-aria-[current=page]:bg-brand-100';
const BADGE =
  'absolute -top-0.5 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white';

/** Bottom bar of phones and tablets: Home, Categories, Cart, Notifications, Account. */
@Component({
  selector: 'sc-bottom-nav',
  imports: [IconComponent, RouterLink, RouterLinkActive, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] text-[11px] font-medium lg:hidden"
      [attr.aria-label]="'nav.label' | t"
    >
      <a
        routerLink="/"
        routerLinkActive
        ariaCurrentWhenActive="page"
        [routerLinkActiveOptions]="{ exact: true }"
        [class]="item"
      >
        <span [class]="pill"><sc-icon name="house" class="size-5.5" /></span>{{ 'nav.home' | t }}
      </a>
      <a routerLink="/categories" routerLinkActive ariaCurrentWhenActive="page" [class]="item">
        <span [class]="pill"><sc-icon name="layout-grid" class="size-5.5" /></span
        >{{ 'nav.categories' | t }}
      </a>
      <button type="button" [class]="item" (click)="cart.drawerOpen.set(true)">
        <span [class]="pill">
          <sc-icon name="shopping-bag" class="size-5.5" />
          @if (cart.count() > 0) {
            <span [class]="badge" aria-hidden="true">{{ cart.count() }}</span>
          }
        </span>
        <span
          >{{ 'nav.cart' | t }}
          @if (cart.count() > 0) {
            <span class="sr-only">{{ 'nav.items' | t: { count: cart.count() } }}</span>
          }
        </span>
      </button>
      @if (auth.isLoggedIn()) {
        <a routerLink="/notifications" routerLinkActive ariaCurrentWhenActive="page" [class]="item">
          <span [class]="pill">
            <sc-icon name="bell" class="size-5.5" />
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
          <span [class]="pill"><sc-icon name="bell" class="size-5.5" /></span>{{ 'nav.alerts' | t }}
        </a>
      }
      <a
        [routerLink]="auth.isLoggedIn() ? '/account' : '/login'"
        routerLinkActive
        ariaCurrentWhenActive="page"
        [class]="item"
      >
        <span [class]="pill"><sc-icon name="user-round" class="size-5.5" /></span
        >{{ 'nav.account' | t }}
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
