import { Injectable, signal } from '@angular/core';

export interface ProductContext {
  name: string;
  /** Path of the product page, e.g. /product/soft-bra */
  path: string;
}

/** Page-level state shared with app-shell widgets (floating chat buttons). */
@Injectable({ providedIn: 'root' })
export class PageContext {
  /** Set while a product page is open, to pre-fill chat messages. */
  readonly product = signal<ProductContext | null>(null);
  /** True while a bar with the price and a button is fixed above the navigation, so the rest moves up. */
  readonly stickyBarVisible = signal(false);
  /** True while a product page has its own "Order on WhatsApp", so small screens need no floating one. */
  readonly hasOrderButton = signal(false);
}
