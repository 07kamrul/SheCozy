import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { Seo } from '../../core/seo';
import { AccountService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { ProductCardComponent } from '../../shared/product-card';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';

@Component({
  selector: 'sc-wishlist-page',
  imports: [ProductCardComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-4 text-xl font-bold">My wishlist</h1>
    @if (items.error()) {
      <sc-error message="Could not load your wishlist." (retry)="items.reload()" />
    } @else if (!items.hasValue()) {
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        @for (i of [1, 2, 3]; track i) {
          <div class="skeleton aspect-[3/4]"></div>
        }
      </div>
    } @else if (items.value().length === 0) {
      <sc-empty
        icon="heart"
        title="Your wishlist is empty"
        text="Tap the heart on any product to save it for later."
        ctaLink="/shop"
      />
    } @else {
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        @for (p of items.value(); track p.id) {
          <div class="relative">
            <sc-product-card [product]="p" [quickActions]="false" />
            <button
              class="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-1 text-xs font-semibold text-red-600 shadow"
              [attr.aria-label]="'Remove ' + p.name_en + ' from wishlist'"
              (click)="remove(p.id)"
            >
              ✕
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class WishlistPage {
  private readonly account = inject(AccountService);
  private readonly toasts = inject(Toasts);
  protected readonly items = rxResource({ stream: () => this.account.wishlist() });

  constructor() {
    inject(Seo).set('My wishlist');
  }

  protected async remove(productId: number): Promise<void> {
    try {
      await firstValueFrom(this.account.removeFromWishlist(productId));
      this.items.reload();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    }
  }
}
