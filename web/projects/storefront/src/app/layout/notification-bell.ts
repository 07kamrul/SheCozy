import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../core/auth.store';
import { NotificationsStore } from '../core/notifications.store';

/** Header bell with unread badge; only for signed-in shoppers. */
@Component({
  selector: 'sc-notification-bell',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (auth.isLoggedIn()) {
      <a
        routerLink="/notifications"
        class="relative flex flex-col items-center p-2 text-xs hover:text-brand-600"
        [attr.aria-label]="
          store.unread() ? 'Notifications, ' + store.unread() + ' unread' : 'Notifications'
        "
      >
        <svg
          class="h-6 w-6"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <path d="M18 16V11a6 6 0 1 0-12 0v5l-2 2h16l-2-2z" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        <span class="hidden sm:block" aria-hidden="true">Alerts</span>
        @if (store.unread() > 0) {
          <span
            class="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[11px] font-bold text-white"
            aria-hidden="true"
            >{{ store.unread() > 99 ? '99+' : store.unread() }}</span
          >
        }
      </a>
    }
  `,
})
export class NotificationBellComponent {
  protected readonly auth = inject(AuthStore);
  protected readonly store = inject(NotificationsStore);
}
