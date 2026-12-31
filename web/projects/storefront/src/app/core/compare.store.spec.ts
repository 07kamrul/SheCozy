import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { COMPARE_KEY, CompareStore } from './compare.store';
import { RECENT_KEY, RecentlyViewedStore } from './recently-viewed.store';
import { Toasts } from './toasts';

const toasts = { info: vi.fn(), error: vi.fn(), success: vi.fn() };

beforeEach(() => {
  localStorage.clear();
  toasts.info.mockClear();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: Toasts, useValue: toasts },
    ],
  });
});

describe('CompareStore', () => {
  it('adds, persists and removes products', () => {
    const store = TestBed.inject(CompareStore);
    store.toggle(1);
    store.toggle(2);
    expect(store.count()).toBe(2);
    expect(JSON.parse(localStorage.getItem(COMPARE_KEY)!)).toEqual([1, 2]);
    store.remove(1);
    expect(store.has(1)).toBe(false);
  });

  it('refuses a fifth product and tells the shopper', () => {
    const store = TestBed.inject(CompareStore);
    [1, 2, 3, 4, 5].forEach((id) => store.toggle(id));
    expect(store.ids()).toEqual([1, 2, 3, 4]);
    expect(toasts.info).toHaveBeenCalledTimes(1);
  });

  it('restores previously stored ids', () => {
    localStorage.setItem(COMPARE_KEY, '[7,8]');
    const store = TestBed.inject(CompareStore);
    store.toggle(9);
    expect(store.ids()).toEqual([7, 8, 9]);
  });

  it('forgets products the shop no longer has', () => {
    const store = TestBed.inject(CompareStore);
    [1, 2, 3].forEach((id) => store.toggle(id));
    store.keepOnly([3, 1]);
    expect(store.ids()).toEqual([1, 3]);
    expect(JSON.parse(localStorage.getItem(COMPARE_KEY)!)).toEqual([1, 3]);
  });
});

describe('RecentlyViewedStore', () => {
  it('records newest first without duplicates and persists', () => {
    const store = TestBed.inject(RecentlyViewedStore);
    store.record(1);
    store.record(2);
    store.record(1);
    expect(store.ids()).toEqual([1, 2]);
    expect(JSON.parse(localStorage.getItem(RECENT_KEY)!)).toEqual([1, 2]);
  });

  it('keeps only the latest 12', () => {
    const store = TestBed.inject(RecentlyViewedStore);
    for (let i = 1; i <= 15; i++) store.record(i);
    expect(store.ids().length).toBe(12);
    expect(store.ids()[0]).toBe(15);
  });
});
