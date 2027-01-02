import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthStore } from '../core/auth.store';
import { CartStore } from '../core/cart.store';
import { NumPipe } from '../core/format';
import { NotificationsStore } from '../core/notifications.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';

const ITEM =
  'group flex flex-col items-center gap-0.5 py-2 text-muted transition aria-[current=page]:font-semibold aria-[current=page]:text-brand-500';
const PILL =
  'relative flex h-7 w-12 items-center justify-center rounded-full transition duration-200 group-aria-[current=page]:bg-brand-100';
const BADGE =
  'absolute -top-0.5 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white shadow-xs tabular-nums';

/** Frosted silk bottom navigation bar for phones & tablets, aligned with SheCozy mobile ergonomics. */
@Component({
  selector: 'sc-bottom-nav',
  imports: [IconComponent, NumPipe, RouterLink, RouterLinkActive, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav
      class="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line/65 bg-white/95 pb-[env(safe-area-inset-bottom)] text-[11px] font-medium shadow-[0_-8px_24px_-10px_rgba(42,22,31,0.14)] backdrop-blur-md lg:hidden"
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
        <span [class]="pill">
          <sc-icon name="shopping-bag" class="size-5" />
          @if (cart.count() > 0) {
            <span [class]="badge" aria-hidden="true">{{
              (cart.count() > 99 ? '99+' : cart.count()) | num
            }}</span>
          }
        </span>
        <span>{{ 'nav.cart' | t }}</span>
      </a>
      @if (auth.isLoggedIn()) {
        <a routerLink="/notifications" routerLinkActive ariaCurrentWhenActive="page" [class]="item">
          <span [class]="pill">
            <sc-icon name="bell" class="size-5" />
            @if (notifications.unread() > 0) {
              <span [class]="badge" aria-hidden="true">{{
                (notifications.unread() > 99 ? '99+' : notifications.unread()) | num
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
        <span [class]="pill"><sc-icon name="user-round" class="size-5" /></span>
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
