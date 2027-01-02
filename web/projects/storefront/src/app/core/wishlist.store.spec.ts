import { PLATFORM_ID, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailure } from './api';
import { ProductCard, User } from './api.types';
import { AuthStore } from './auth.store';
import { AccountService } from './services';
import { Toasts } from './toasts';
import { WishlistStore } from './wishlist.store';

const USER = { id: 1 } as User;
const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(loggedIn = true) {
  const user = signal<User | null>(loggedIn ? USER : null);
  const account = {
    wishlist: vi.fn(() => of([{ id: 7 } as ProductCard])),
    addToWishlist: vi.fn(() => of(null)),
    removeFromWishlist: vi.fn(() => of(null)),
  };
  const router = { navigate: vi.fn(), url: '/shop' };
  const toasts = { error: vi.fn(), success: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: AuthStore, useValue: { user, isLoggedIn: computed(() => user() !== null) } },
      { provide: AccountService, useValue: account },
      { provide: Router, useValue: router },
      { provide: Toasts, useValue: toasts },
    ],
  });
  const store = TestBed.inject(WishlistStore);
  TestBed.tick();
  return { store, user, account, router, toasts };
}

describe('WishlistStore', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('loads saved product ids once the shopper is signed in', async () => {
    const { store, account } = setup();
    await flush();
    expect(account.wishlist).toHaveBeenCalledTimes(1);
    expect(store.has(7)).toBe(true);
  });

  it('adds a product optimistically and calls the API', async () => {
    const { store, account } = setup();
    await flush();
    await store.toggle(3);
    expect(account.addToWishlist).toHaveBeenCalledWith(3);
    expect(store.has(3)).toBe(true);
  });

  it('removes a product that is already saved', async () => {
    const { store, account } = setup();
    await flush();
    await store.toggle(7);
    expect(account.removeFromWishlist).toHaveBeenCalledWith(7);
    expect(store.has(7)).toBe(false);
  });

  it('reverts and shows a toast when the API call fails', async () => {
    const { store, account, toasts } = setup();
    account.addToWishlist.mockReturnValue(
      throwError(() => new ApiFailure('X', 'Could not save', 500)),
    );
    await flush();
    await store.toggle(3);
    expect(store.has(3)).toBe(false);
    expect(toasts.error).toHaveBeenCalledWith(expect.objectContaining({ en: 'Could not save' }));
  });

  it('sends guests to login with a return url', async () => {
    const { store, router, account } = setup(false);
    await store.toggle(3, '/product/soft-bra');
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/product/soft-bra' },
    });
    expect(account.addToWishlist).not.toHaveBeenCalled();
  });

  it('forgets saved ids after logout', async () => {
    const { store, user } = setup();
    await flush();
    user.set(null);
    TestBed.tick();
    expect(store.has(7)).toBe(false);
  });

  it('tells whether the saved ids are known, so an empty list is not mistaken for "nothing saved"', async () => {
    const { store, user, account } = setup();
    expect(store.isLoaded()).toBe(false);
    await flush();
    expect(store.isLoaded()).toBe(true);

    account.wishlist.mockReturnValue(throwError(() => new ApiFailure('X', 'offline', 0)));
    user.set({ id: 2 } as User);
    TestBed.tick();
    await flush();
    expect(store.isLoaded()).toBe(false);
  });
});
