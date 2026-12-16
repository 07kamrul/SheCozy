import { DestroyRef, Injectable, PLATFORM_ID, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';

import { PageMeta } from './api.types';
import { AuthStore } from './auth.store';
import { NotificationService } from './services';

/** Navigation-triggered refreshes happen at most this often. */
export const NOTIFICATION_REFRESH_MS = 60_000;

export function unreadFromMeta(meta: PageMeta): number {
  const value = meta.unread ?? meta.facets?.unread ?? 0;
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * Unread notification count for the header bell / bottom nav. Browser-only: refreshes on
 * login, after navigation (throttled) and after marking notifications read. No polling.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsStore {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(NotificationService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _unread = signal(0);
  readonly unread = this._unread.asReadonly();
  private lastFetched = 0;

  constructor() {
    if (!this.isBrowser) return;
    effect(() => {
      const user = this.auth.user();
      untracked(() => {
        if (user) void this.refresh(true);
        else this.reset();
      });
    });
    const sub = inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => void this.refresh());
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  /** `force` bypasses the throttle (login, after mark-read). */
  async refresh(force = false): Promise<void> {
    if (!this.isBrowser || !this.auth.isLoggedIn()) return;
    const now = Date.now();
    if (!force && now - this.lastFetched < NOTIFICATION_REFRESH_MS) return;
    this.lastFetched = now;
    try {
      const page = await firstValueFrom(this.api.list(1, 1));
      this._unread.set(unreadFromMeta(page.meta));
    } catch {
      // Badge is best-effort; keep the last known count.
    }
  }

  async markRead(id: number): Promise<void> {
    await firstValueFrom(this.api.markRead(id));
    await this.refresh(true);
  }

  async markAllRead(): Promise<void> {
    await firstValueFrom(this.api.markAllRead());
    this._unread.set(0);
  }

  private reset(): void {
    this._unread.set(0);
    this.lastFetched = 0;
  }
}
