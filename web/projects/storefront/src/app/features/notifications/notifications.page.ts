import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';

import { errorMessage } from '../../core/api';
import { AppNotification } from '../../core/api.types';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { LocalDatePipe } from '../../core/local-date';
import { NotificationsStore } from '../../core/notifications.store';
import { Seo } from '../../core/seo';
import { NotificationService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { IconComponent } from '../../shared/icon';
import { PaginationComponent } from '../../shared/pagination';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { notificationLink } from './notification-link';
import { NOTIFICATIONS_TEXT } from './notifications.text';

const PAGE_SIZE = 20;

/** S2: the signed-in shopper's notification centre. */
@Component({
  selector: 'sc-notifications-page',
  imports: [
    EmptyStateComponent,
    ErrorStateComponent,
    IconComponent,
    LocalDatePipe,
    PaginationComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-4xl py-6 lg:py-8">
      <div class="mb-6 flex items-center justify-between gap-3">
        <h1 class="page-title">{{ 'nav.alerts' | t }}</h1>
        @if (store.unread() > 0) {
          <button class="btn-quiet px-5 text-xs" [disabled]="busy()" (click)="markAll()">
            {{ text.markAll | t }}
          </button>
        }
      </div>
      @if (list.error()) {
        <sc-error [message]="text.failed" (retry)="list.reload()" />
      } @else if (!list.hasValue()) {
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="skeleton mb-3 h-20 rounded-card"></div>
        }
      } @else {
        @let data = list.value();
        <ul class="space-y-3">
          @for (n of data.items; track n.id) {
            <li>
              <button
                class="flex w-full gap-4 rounded-card border border-line p-4 text-left transition hover:border-brand-500 sm:p-5"
                [class]="n.read_at ? 'bg-white' : 'bg-brand-100'"
                (click)="open(n)"
              >
                <sc-icon name="bell" class="mt-0.5 text-brand-500" />
                <span class="min-w-0 flex-1">
                  <span class="flex flex-wrap justify-between gap-x-4">
                    <span class="font-bold">
                      {{ i18n.pick(n.title, n.title_bn) }}
                      @if (!n.read_at) {
                        <span class="sr-only">{{ text.unread | t }}</span>
                      }
                    </span>
                    <span class="text-xs text-muted">{{ n.created_at | localDate: 'time' }}</span>
                  </span>
                  @if (n.body) {
                    <span class="mt-1 block text-sm text-muted">{{
                      i18n.pick(n.body, n.body_bn)
                    }}</span>
                  }
                </span>
              </button>
            </li>
          } @empty {
            <li>
              <sc-empty icon="bell" [title]="text.none | t" [text]="text.noneText | t" />
            </li>
          }
        </ul>
        <sc-pagination
          class="mt-8 block"
          [page]="page()"
          [total]="data.meta.total"
          [limit]="pageSize"
          (pageChange)="page.set($event)"
        />
      }
    </div>
  `,
})
export class NotificationsPage {
  private readonly api = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  protected readonly i18n = inject(I18nStore);
  protected readonly store = inject(NotificationsStore);

  protected readonly text = NOTIFICATIONS_TEXT;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly page = signal(1);
  protected readonly busy = signal(false);
  protected readonly list = rxResource({
    params: () => this.page(),
    stream: ({ params }) => this.api.list(params, PAGE_SIZE),
  });

  constructor() {
    inject(Seo).set(messageOf('nav.alerts'));
  }

  protected async open(n: AppNotification): Promise<void> {
    if (!n.read_at) {
      try {
        await this.store.markRead(n.id);
        this.list.reload();
      } catch (err) {
        this.toasts.error(errorMessage(err));
      }
    }
    const link = notificationLink(n);
    if (link) void this.router.navigateByUrl(link);
  }

  protected async markAll(): Promise<void> {
    this.busy.set(true);
    try {
      await this.store.markAllRead();
      this.list.reload();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
