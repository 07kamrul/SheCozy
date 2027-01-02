import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailure } from '../core/api';
import { ProductCard, ProductDetail, Variant } from '../core/api.types';
import { CartStore } from '../core/cart.store';
import { CatalogService } from '../core/services';
import { Toasts } from '../core/toasts';
import { QuickAddStore, directVariant } from './quick-add.store';

const variant = (id: number, inStock = true) => ({ id, in_stock: inStock }) as Variant;
const detail = (variants: Variant[]) => ({ slug: 'bra', variants }) as ProductDetail;
const CARD = { id: 1, slug: 'bra' } as ProductCard;

describe('directVariant', () => {
  it('returns the only variant when it is in stock', () => {
    expect(directVariant(detail([variant(5)]))?.id).toBe(5);
  });

  it('returns null when the shopper has to choose', () => {
    expect(directVariant(detail([variant(5), variant(6)]))).toBeNull();
  });

  it('returns null when the only variant is sold out', () => {
    expect(directVariant(detail([variant(5, false)]))).toBeNull();
  });
});

describe('QuickAddStore', () => {
  let catalog: { product: ReturnType<typeof vi.fn> };
  let cart: { add: ReturnType<typeof vi.fn> };
  let toasts: { error: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    TestBed.resetTestingModule();
    catalog = { product: vi.fn() };
    cart = { add: vi.fn(() => Promise.resolve(true)) };
    toasts = { error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogService, useValue: catalog },
        { provide: CartStore, useValue: cart },
        { provide: Toasts, useValue: toasts },
      ],
    });
  });

  it('adds single-variant products straight to the cart', async () => {
    catalog.product.mockReturnValue(of(detail([variant(5)])));
    const store = TestBed.inject(QuickAddStore);
    await store.start(CARD);
    expect(cart.add).toHaveBeenCalledWith(5, 1);
    expect(store.product()).toBeNull();
  });

  it('opens the picker when the product has several variants', async () => {
    const p = detail([variant(5), variant(6)]);
    catalog.product.mockReturnValue(of(p));
    const store = TestBed.inject(QuickAddStore);
    await store.start(CARD);
    expect(cart.add).not.toHaveBeenCalled();
    expect(store.product()).toBe(p);
  });

  it('tells the shopper when nothing is in stock', async () => {
    catalog.product.mockReturnValue(of(detail([variant(5, false)])));
    const store = TestBed.inject(QuickAddStore);
    await store.start(CARD);
    expect(cart.add).not.toHaveBeenCalled();
    expect(toasts.error).toHaveBeenCalledWith({
      en: 'Sorry, this product is out of stock.',
      bn: 'দুঃখিত, পণ্যটি স্টকে নেই।',
    });
  });

  it('shows the API error when the product cannot be loaded', async () => {
    const failure = new ApiFailure('NF', 'Not found', 404, {}, 'পাওয়া যায়নি');
    catalog.product.mockReturnValue(throwError(() => failure));
    const store = TestBed.inject(QuickAddStore);
    await store.start(CARD);
    expect(toasts.error).toHaveBeenCalledWith({ en: 'Not found', bn: 'পাওয়া যায়নি' });
    expect(store.loadingId()).toBeNull();
  });

  it('closes the picker after a successful add', async () => {
    catalog.product.mockReturnValue(of(detail([variant(5), variant(6)])));
    const store = TestBed.inject(QuickAddStore);
    await store.start(CARD);
    await store.addVariant(6);
    expect(cart.add).toHaveBeenCalledWith(6, 1);
    expect(store.product()).toBeNull();
  });
});
