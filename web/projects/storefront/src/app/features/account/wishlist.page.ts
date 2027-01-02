import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { messageOf } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { AccountService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { WishlistStore } from '../../core/wishlist.store';
import { ProductGridComponent } from '../../shared/product-grid';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';

/** Saved products. Tapping the heart of a product takes it off the list. */
@Component({
  selector: 'sc-wishlist-page',
  imports: [ProductGridComponent, EmptyStateComponent, ErrorStateComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title mb-5">{{ 'wishlist.title' | t }}</h1>
    @if (items.error()) {
      <sc-error [message]="'wishlist.failed' | t" (retry)="items.reload()" />
    } @else if (!items.hasValue()) {
      <sc-product-grid [loading]="true" [dense]="false" [expected]="4" />
    } @else if (saved().length === 0) {
      <sc-empty
        icon="heart"
        [title]="'wishlist.empty' | t"
        [text]="'wishlist.emptyText' | t"
        ctaLink="/shop"
      />
    } @else {
      <h2 class="sr-only">{{ 'catalog.products' | t }}</h2>
      <sc-product-grid [products]="saved()" [dense]="false" />
    }
  `,
})
export class WishlistPage {
  private readonly account = inject(AccountService);
  private readonly wishlist = inject(WishlistStore);
  protected readonly items = rxResource({ stream: () => this.account.wishlist() });

  protected readonly saved = computed(() => {
    const products = this.items.hasValue() ? this.items.value() : [];
    const ids = this.wishlist.ids();
    return this.wishlist.isLoaded() ? products.filter((p) => ids.has(p.id)) : products;
  });

  constructor() {
    inject(Seo).set(messageOf('wishlist.title'));
  }
}
