import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../core/auth.store';
import { NumPipe } from '../core/format';
import { I18nStore } from '../core/i18n.store';
import { NotificationsStore } from '../core/notifications.store';
import { IconComponent } from '../shared/icon';

/** Header bell with unread badge; only for signed-in shoppers. */
@Component({
  selector: 'sc-notification-bell',
  imports: [IconComponent, NumPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (auth.isLoggedIn()) {
      <a
        routerLink="/notifications"
        class="icon-btn"
        [attr.aria-label]="i18n.t('header.unread', { count: store.unread() })"
        [title]="i18n.t('nav.alerts')"
      >
        <sc-icon name="bell" class="size-6" />
        @if (store.unread() > 0) {
          <span class="count-badge">{{
            (store.unread() > 99 ? '99+' : store.unread()) | num
          }}</span>
        }
      </a>
    }
  `,
})
export class NotificationBellComponent {
  protected readonly auth = inject(AuthStore);
  protected readonly i18n = inject(I18nStore);
  protected readonly store = inject(NotificationsStore);
}
