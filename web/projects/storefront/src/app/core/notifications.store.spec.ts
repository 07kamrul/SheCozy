import { PLATFORM_ID, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { User } from './api.types';
import { AuthStore } from './auth.store';
import { NOTIFICATION_REFRESH_MS, NotificationsStore, unreadFromMeta } from './notifications.store';
import { NotificationService } from './services';

const page = (unread: number) =>
  of({ items: [], meta: { page: 1, limit: 1, total: 3, facets: { unread } } });

function setup(opts: { loggedIn?: boolean; platform?: string } = {}) {
  const user = signal<User | null>(opts.loggedIn === false ? null : ({ id: 1 } as User));
  const events = new Subject<unknown>();
  const api = {
    list: vi.fn(() => page(4)),
    markRead: vi.fn(() => of(null)),
    markAllRead: vi.fn(() => of(null)),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: PLATFORM_ID, useValue: opts.platform ?? 'browser' },
      { provide: AuthStore, useValue: { user, isLoggedIn: computed(() => user() !== null) } },
      { provide: NotificationService, useValue: api },
      { provide: Router, useValue: { events } },
    ],
  });
  const store = TestBed.inject(NotificationsStore);
  TestBed.tick();
  return { store, user, events, api };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const navigate = (events: Subject<unknown>) =>
  events.next(new NavigationEnd(1, '/shop', '/shop'));

describe('NotificationsStore', () => {
  let now = 1_000_000;
  beforeEach(() => {
    TestBed.resetTestingModule();
    now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  it('fetches the unread count when the shopper signs in', async () => {
    const { store, api } = setup();
    await flush();
    expect(api.list).toHaveBeenCalledWith(1, 1);
    expect(store.unread()).toBe(4);
  });

  it('does not call the API for guests', async () => {
    const { store, api } = setup({ loggedIn: false });
    await store.refresh(true);
    expect(api.list).not.toHaveBeenCalled();
    expect(store.unread()).toBe(0);
  });

  it('throttles refreshes triggered by navigation', async () => {
    const { events, api } = setup();
    await flush();
    navigate(events);
    await flush();
    expect(api.list).toHaveBeenCalledTimes(1);
    now += NOTIFICATION_REFRESH_MS + 1;
    navigate(events);
    await flush();
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('never calls the API during server rendering', async () => {
    const { api } = setup({ platform: 'server' });
    await flush();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('marks one notification read and re-syncs the count', async () => {
    const { store, api } = setup();
    await flush();
    api.list.mockReturnValue(page(3));
    await store.markRead(9);
    expect(api.markRead).toHaveBeenCalledWith(9);
    expect(store.unread()).toBe(3);
  });

  it('zeroes the count after marking everything read', async () => {
    const { store, api } = setup();
    await flush();
    await store.markAllRead();
    expect(api.markAllRead).toHaveBeenCalled();
    expect(store.unread()).toBe(0);
  });

  it('resets the count on logout', async () => {
    const { store, user } = setup();
    await flush();
    user.set(null);
    TestBed.tick();
    expect(store.unread()).toBe(0);
  });
});

describe('unreadFromMeta', () => {
  it('reads facets.unread', () => {
    expect(unreadFromMeta({ page: 1, limit: 1, total: 0, facets: { unread: 5 } })).toBe(5);
  });

  it('reads a top-level unread', () => {
    expect(unreadFromMeta({ page: 1, limit: 1, total: 0, unread: 2 })).toBe(2);
  });

  it('defaults to zero for missing or invalid values', () => {
    expect(unreadFromMeta({ page: 1, limit: 1, total: 0 })).toBe(0);
    expect(unreadFromMeta({ page: 1, limit: 1, total: 0, unread: -3 })).toBe(0);
  });
});
