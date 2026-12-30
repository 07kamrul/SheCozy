import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ProductCard } from '../../core/api.types';
import { AccountService } from '../../core/services';
import { WishlistStore } from '../../core/wishlist.store';
import { WishlistPage } from './wishlist.page';

const product = (id: number, name: string): ProductCard => ({
  id,
  slug: `product-${id}`,
  name_en: name,
  name_bn: null,
  image_url: null,
  price: '650.00',
  compare_at_price: null,
  discount_percent: 0,
  avg_rating: '0.0',
  review_count: 0,
  in_stock: true,
  tags: [],
});

describe('WishlistPage', () => {
  const ids = signal<ReadonlySet<number>>(new Set());
  const isLoaded = signal(false);
  const wishlist = {
    ids,
    isLoaded,
    toggle: vi.fn((id: number) => ids.update((all) => new Set([...all].filter((i) => i !== id)))),
  };

  async function create(): Promise<ComponentFixture<WishlistPage>> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: WishlistStore, useValue: wishlist },
        {
          provide: AccountService,
          useValue: { wishlist: () => of([product(1, 'Cotton Bra'), product(2, 'Satin Robe')]) },
        },
      ],
    });
    const fixture = TestBed.createComponent(WishlistPage);
    await fixture.whenStable();
    return fixture;
  }

  const text = (fixture: ComponentFixture<WishlistPage>): string =>
    (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(() => {
    ids.set(new Set());
    isLoaded.set(false);
  });

  it('shows the saved products while the hearts are still loading', async () => {
    const shown = text(await create());
    expect(shown).toContain('Cotton Bra');
    expect(shown).toContain('Satin Robe');
  });

  it('takes a product off the list when its heart is tapped', async () => {
    ids.set(new Set([1, 2]));
    isLoaded.set(true);
    const fixture = await create();
    const heart = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[aria-label="Remove Cotton Bra from wishlist"]',
    );
    heart!.click();
    await fixture.whenStable();
    expect(wishlist.toggle).toHaveBeenCalledWith(1);
    expect(text(fixture)).not.toContain('Cotton Bra');
    expect(text(fixture)).toContain('Satin Robe');
  });

  it('says so when the last product is gone', async () => {
    isLoaded.set(true);
    expect(text(await create())).toContain('Your wishlist is empty');
  });
});
