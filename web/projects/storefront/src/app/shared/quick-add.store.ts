import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../core/api';
import { ProductCard, ProductDetail, Variant } from '../core/api.types';
import { CartStore } from '../core/cart.store';
import { Message } from '../core/i18n/message';
import { CatalogService } from '../core/services';
import { Toasts } from '../core/toasts';

const SOLD_OUT: Message = {
  en: 'Sorry, this product is out of stock.',
  bn: 'দুঃখিত, পণ্যটি স্টকে নেই।',
};

/** The variant to add without asking, when the product has exactly one in-stock option. */
export function directVariant(p: ProductDetail): Variant | null {
  return p.variants.length === 1 && p.variants[0].in_stock ? p.variants[0] : null;
}

/** Card "add to cart": adds directly, or opens the variant picker sheet when there is a choice. */
@Injectable({ providedIn: 'root' })
export class QuickAddStore {
  private readonly catalog = inject(CatalogService);
  private readonly cart = inject(CartStore);
  private readonly toasts = inject(Toasts);

  private readonly _product = signal<ProductDetail | null>(null);
  private readonly _loadingId = signal<number | null>(null);
  /** Product whose variant picker is open. */
  readonly product = this._product.asReadonly();
  /** Card currently fetching product detail (spinner on its button). */
  readonly loadingId = this._loadingId.asReadonly();

  async start(card: Pick<ProductCard, 'id' | 'slug'>): Promise<void> {
    if (this._loadingId() !== null) return;
    this._loadingId.set(card.id);
    try {
      const detail = await firstValueFrom(this.catalog.product(card.slug));
      const only = directVariant(detail);
      if (only) await this.cart.add(only.id, 1);
      else if (detail.variants.some((v) => v.in_stock)) this._product.set(detail);
      else this.toasts.error(SOLD_OUT);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this._loadingId.set(null);
    }
  }

  async addVariant(variantId: number): Promise<void> {
    if (await this.cart.add(variantId, 1)) this.close();
  }

  close(): void {
    this._product.set(null);
  }
}
