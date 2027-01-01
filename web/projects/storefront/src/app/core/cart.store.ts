import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { Api, ApiFailure, errorMessage } from './api';
import { Analytics } from './analytics.service';
import { itemFromLine } from './analytics-events';
import { Cart } from './api.types';
import { CART_TOKEN_KEY } from './interceptors';
import { BrowserStorage } from './storage';
import { Toasts } from './toasts';

/** Answers to a cart token that the server cannot read, as opposed to one that it cannot look up right now. */
const REFUSED_TOKEN: readonly number[] = [400, 404, 422];

/** Server-backed cart; the guest cart token is kept in localStorage. */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly api = inject(Api);
  private readonly storage = inject(BrowserStorage);
  private readonly toasts = inject(Toasts);
  private readonly analytics = inject(Analytics);

  private readonly _cart = signal<Cart | null>(null);
  private readonly _busy = signal(false);
  readonly drawerOpen = signal(false);

  readonly cart = this._cart.asReadonly();
  readonly busy = this._busy.asReadonly();
  readonly count = computed(() => this._cart()?.item_count ?? 0);
  readonly isEmpty = computed(() => (this._cart()?.items.length ?? 0) === 0);

  async load(): Promise<void> {
    if (!this.storage.get(CART_TOKEN_KEY)) return;
    try {
      this.apply(await firstValueFrom(this.api.get<Cart>('/cart')));
    } catch (err) {
      // After any other problem, e.g. without a connection, the bag is still there next time.
      if (err instanceof ApiFailure && REFUSED_TOKEN.includes(err.status)) this.reset();
    }
  }

  async add(variantId: number, qty = 1): Promise<boolean> {
    const added = await this.addToCart(variantId, qty);
    const line = this._cart()?.items.find((i) => i.variant_id === variantId);
    if (added && line) this.analytics.track({ type: 'add_to_cart', item: itemFromLine(line, qty) });
    return added;
  }

  private addToCart(variantId: number, qty: number): Promise<boolean> {
    return this.run(async () => {
      if (!this.storage.get(CART_TOKEN_KEY)) {
        this.apply(await firstValueFrom(this.api.post<Cart>('/cart')));
      }
      this.apply(
        await firstValueFrom(this.api.post<Cart>('/cart/items', { variant_id: variantId, qty })),
      );
      this.drawerOpen.set(true);
    });
  }

  setQty(itemId: number, qty: number): Promise<boolean> {
    return this.run(async () =>
      this.apply(await firstValueFrom(this.api.patch<Cart>(`/cart/items/${itemId}`, { qty }))),
    );
  }

  setVariant(itemId: number, variantId: number): Promise<boolean> {
    return this.run(async () =>
      this.apply(
        await firstValueFrom(
          this.api.patch<Cart>(`/cart/items/${itemId}`, { variant_id: variantId }),
        ),
      ),
    );
  }

  remove(itemId: number): Promise<boolean> {
    return this.run(async () =>
      this.apply(await firstValueFrom(this.api.delete<Cart>(`/cart/items/${itemId}`))),
    );
  }

  applyCoupon(code: string): Promise<boolean> {
    return this.run(async () =>
      this.apply(await firstValueFrom(this.api.post<Cart>('/cart/coupon', { code }))),
    );
  }

  removeCoupon(): Promise<boolean> {
    return this.run(async () =>
      this.apply(await firstValueFrom(this.api.delete<Cart>('/cart/coupon'))),
    );
  }

  /** After login: attach the guest cart to the account. */
  async mergeIntoAccount(): Promise<void> {
    const token = this.storage.get(CART_TOKEN_KEY);
    if (!token) return;
    try {
      this.apply(await firstValueFrom(this.api.post<Cart>('/cart/merge', { cart_token: token })));
    } catch {
      /* nothing to merge */
    }
  }

  /** Order placed: the server has already emptied the cart. */
  reset(): void {
    this._cart.set(null);
    this.storage.remove(CART_TOKEN_KEY);
  }

  private apply(cart: Cart): void {
    this.storage.set(CART_TOKEN_KEY, cart.token);
    this._cart.set(cart);
  }

  private async run(action: () => Promise<void>): Promise<boolean> {
    this._busy.set(true);
    try {
      await action();
      return true;
    } catch (err) {
      this.toasts.error(errorMessage(err));
      return false;
    } finally {
      this._busy.set(false);
    }
  }
}
