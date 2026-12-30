import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';

import { errorMessage } from '../../core/api';
import { AppNotification } from '../../core/api.types';
import { NotificationsStore } from '../../core/notifications.store';
import { Seo } from '../../core/seo';
import { NotificationService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { PaginationComponent } from '../../shared/pagination';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { notificationLink } from './notification-link';

const PAGE_SIZE = 20;

/** S2: the signed-in shopper's notification centre. */
@Component({
  selector: 'sc-notifications-page',
  imports: [DatePipe, PaginationComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-4 sm:py-6">
      <div class="mx-auto max-w-3xl">
      <div class="mb-4 flex items-center justify-between gap-3">
        <h1 class="text-2xl sm:text-3xl">Notifications</h1>
        @if (store.unread() > 0) {
          <button
            class="text-sm font-semibold text-brand-600 hover:underline disabled:opacity-50"
            [disabled]="busy()"
            (click)="markAll()"
          >
            Mark all read
          </button>
        }
      </div>
      @if (list.error()) {
        <sc-error message="Could not load notifications." (retry)="list.reload()" />
      } @else if (!list.hasValue()) {
        @for (i of [1, 2, 3, 4]; track i) {
          <div class="skeleton mb-2 h-16"></div>
        }
      } @else {
        @let data = list.value();
        <ul class="divide-y divide-line overflow-hidden rounded-card border border-line bg-white">
          @for (n of data.items; track n.id) {
            <li>
              <button
                class="flex w-full gap-3 p-4 text-left transition hover:bg-brand-50"
                [class.bg-brand-50]="!n.read_at"
                (click)="open(n)"
              >
                <span
                  class="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                  [class]="n.read_at ? 'bg-transparent' : 'bg-brand-500'"
                  aria-hidden="true"
                ></span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm" [class.font-bold]="!n.read_at">
                    {{ n.title }}
                    @if (!n.read_at) {
                      <span class="sr-only">(unread)</span>
                    }
                  </span>
                  @if (n.body) {
                    <span class="mt-0.5 block text-sm text-gray-700">{{ n.body }}</span>
                  }
                  <span class="mt-1 block text-xs text-muted">{{
                    n.created_at | date: 'medium'
                  }}</span>
                </span>
              </button>
            </li>
          } @empty {
            <li>
              <sc-empty icon="bell" title="No notifications yet" text="Order updates will show up here." />
            </li>
          }
        </ul>
        <sc-pagination
          [page]="page()"
          [total]="data.meta.total"
          [limit]="pageSize"
          (pageChange)="page.set($event)"
        />
      }
      </div>
    </div>
  `,
})
export class NotificationsPage {
  private readonly api = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  protected readonly store = inject(NotificationsStore);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly page = signal(1);
  protected readonly busy = signal(false);
  protected readonly list = rxResource({
    params: () => this.page(),
    stream: ({ params }) => this.api.list(params, PAGE_SIZE),
  });

  constructor() {
    inject(Seo).set('Notifications');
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
