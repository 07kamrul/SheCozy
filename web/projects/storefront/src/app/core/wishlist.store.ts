import { Injectable, PLATFORM_ID, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from './api';
import { AuthStore } from './auth.store';
import { AccountService } from './services';
import { Toasts } from './toasts';

/** Ids of the signed-in shopper's wishlisted products, so every heart icon stays in sync. */
@Injectable({ providedIn: 'root' })
export class WishlistStore {
  private readonly auth = inject(AuthStore);
  private readonly account = inject(AccountService);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  private readonly _ids = signal<ReadonlySet<number>>(new Set());
  readonly ids = this._ids.asReadonly();
  private readonly _isLoaded = signal(false);
  /** True once `ids` holds what is really saved, so an id that is missing means "not saved". */
  readonly isLoaded = this._isLoaded.asReadonly();

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    effect(() => {
      const user = this.auth.user();
      untracked(() => (user ? void this.load() : this.reset()));
    });
  }

  has(productId: number): boolean {
    return this._ids().has(productId);
  }

  /** Guests are sent to login and brought back to `returnUrl` afterwards. */
  async toggle(productId: number, returnUrl = this.router.url): Promise<void> {
    if (!this.auth.isLoggedIn()) {
      void this.router.navigate(['/login'], { queryParams: { returnUrl } });
      return;
    }
    const adding = !this.has(productId);
    this.setMember(productId, adding);
    try {
      await firstValueFrom(
        adding ? this.account.addToWishlist(productId) : this.account.removeFromWishlist(productId),
      );
    } catch (err) {
      this.setMember(productId, !adding);
      this.toasts.error(errorMessage(err));
    }
  }

  private async load(): Promise<void> {
    try {
      const items = await firstValueFrom(this.account.wishlist());
      this._ids.set(new Set(items.map((p) => p.id)));
      this._isLoaded.set(true);
    } catch {
      // Non-critical: hearts simply show as empty until the next login.
      this.reset();
    }
  }

  private reset(): void {
    this._ids.set(new Set());
    this._isLoaded.set(false);
  }

  private setMember(productId: number, member: boolean): void {
    this._ids.update((ids) => {
      const next = new Set(ids);
      if (member) next.add(productId);
      else next.delete(productId);
      return next;
    });
  }
}
