import { TestBed } from '@angular/core/testing';
import { NEVER, Observable, of, throwError } from 'rxjs';

import { Analytics } from './analytics.service';
import { Api, ApiFailure } from './api';
import { Cart } from './api.types';
import { CartStore } from './cart.store';
import { CART_TOKEN_KEY } from './interceptors';
import { BrowserStorage } from './storage';

const BAG = { token: 'bag-1', item_count: 1, items: [{ id: 1, variant_id: 5 }] } as Cart;

describe('CartStore', () => {
  const get = vi.fn((_path: string): Observable<Cart> => NEVER);
  const post = vi.fn((_path: string, _body?: unknown): Observable<Cart> => NEVER);
  let kept: Map<string, string>;
  let store: CartStore;

  beforeEach(() => {
    vi.resetAllMocks();
    kept = new Map([[CART_TOKEN_KEY, BAG.token]]);
    const storage = {
      get: (key: string) => kept.get(key) ?? null,
      set: (key: string, value: string) => kept.set(key, value),
      remove: (key: string) => kept.delete(key),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { get, post } },
        { provide: BrowserStorage, useValue: storage },
        { provide: Analytics, useValue: { track: vi.fn() } },
      ],
    });
    store = TestBed.inject(CartStore);
  });

  it('opens the bag drawer when something is added', async () => {
    post.mockReturnValue(of(BAG));
    expect(store.drawerOpen()).toBe(false);

    await store.add(5);

    expect(store.drawerOpen()).toBe(true);
  });

  it('shows the bag that the server has', async () => {
    get.mockReturnValue(of(BAG));
    await store.load();
    expect(store.count()).toBe(1);
  });

  it.each([
    new ApiFailure('NETWORK', 'Network error', 0),
    new ApiFailure('HTTP_502', 'Bad gateway', 502),
    new ApiFailure('TOO_MANY_REQUESTS', 'Slow down', 429),
  ])('keeps the bag for later when it cannot be loaded now: $code', async (problem) => {
    get.mockReturnValueOnce(of(BAG)).mockReturnValue(throwError(() => problem));
    await store.load();
    await store.load();
    expect(kept.get(CART_TOKEN_KEY)).toBe(BAG.token);
    expect(store.count()).toBe(1);
  });

  it('starts with a new bag when the server does not accept the old one', async () => {
    get.mockReturnValue(throwError(() => new ApiFailure('VALIDATION_ERROR', 'Invalid input', 422)));
    await store.load();
    expect(kept.has(CART_TOKEN_KEY)).toBe(false);
    expect(store.cart()).toBeNull();
  });
});
