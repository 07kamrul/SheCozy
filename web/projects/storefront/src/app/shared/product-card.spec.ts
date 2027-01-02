import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ProductCard } from '../core/api.types';
import { COMPARE_KEY } from '../core/compare.store';
import { I18nStore } from '../core/i18n.store';
import { DEFAULT_SETTINGS, SettingsStore } from '../core/settings.store';
import { WishlistStore } from '../core/wishlist.store';
import { ProductCardComponent } from './product-card';
import { QuickAddStore } from './quick-add.store';

const PRODUCT: ProductCard = {
  id: 7,
  slug: 'cotton-bra',
  name_en: 'Cotton Bra',
  name_bn: 'কটন ব্রা',
  image_url: '/media/products/bra.webp',
  price: '650.00',
  compare_at_price: null,
  discount_percent: 0,
  avg_rating: '0.0',
  review_count: 0,
  in_stock: true,
  tags: [],
};

describe('ProductCardComponent', () => {
  const saved = signal<ReadonlySet<number>>(new Set());
  const wishlist = { ids: saved, toggle: vi.fn(() => Promise.resolve()) };
  const quickAdd = { loadingId: signal<number | null>(null), start: vi.fn() };

  beforeEach(() => {
    localStorage.removeItem(COMPARE_KEY);
    saved.set(new Set());
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: WishlistStore, useValue: wishlist },
        { provide: QuickAddStore, useValue: quickAdd },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal({
              ...DEFAULT_SETTINGS,
              features: { ...DEFAULT_SETTINGS.features, compare: true },
            }),
          },
        },
      ],
    });
  });

  function create(change: Partial<ProductCard> = {}): ComponentFixture<ProductCardComponent> {
    const fixture = TestBed.createComponent(ProductCardComponent);
    fixture.componentRef.setInput('product', { ...PRODUCT, ...change });
    fixture.detectChanges();
    return fixture;
  }

  const element = (fixture: ComponentFixture<ProductCardComponent>): HTMLElement =>
    fixture.nativeElement as HTMLElement;
  const button = (card: HTMLElement, label: string): HTMLButtonElement | null =>
    card.querySelector(`button[aria-label="${label}"]`);

  it('always shows the heart, and fills it once the product is saved', () => {
    const fixture = create();
    const heart = button(element(fixture), 'Save Cotton Bra to wishlist');
    expect(heart?.getAttribute('aria-pressed')).toBe('false');
    expect(heart?.className).not.toContain('opacity-0');

    heart?.click();
    expect(wishlist.toggle).toHaveBeenCalledWith(7);

    saved.set(new Set([7]));
    fixture.detectChanges();
    const full = button(element(fixture), 'Remove Cotton Bra from wishlist');
    expect(full?.getAttribute('aria-pressed')).toBe('true');
    expect(full?.querySelector('svg')?.getAttribute('fill')).toBe('currentColor');
  });

  it('puts the product in the cart from the card', () => {
    const card = element(create());
    button(card, 'Quick add Cotton Bra')?.click();
    expect(quickAdd.start).toHaveBeenCalledWith(PRODUCT);
  });

  it('keeps the compare button', () => {
    expect(button(element(create()), 'Compare Cotton Bra')).not.toBeNull();
  });

  // The server draws every card as not saved. A card further down only wakes up once the wishlist is known, and then
  // classes that depend on the state would be added to those of the server instead of replacing them.
  it('has the same classes in every state, so none from the server can stay behind', () => {
    const fixture = create();
    const labels = ['Save Cotton Bra to wishlist', 'Compare Cotton Bra'];
    const buttons = labels.map((label) => button(element(fixture), label)!);
    const before = buttons.map((b) => b.className);

    saved.set(new Set([7]));
    buttons[1].click();
    fixture.detectChanges();

    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'true']);
    expect(buttons.map((b) => b.className)).toEqual(before);
    for (const b of buttons) expect(b.className).toContain('aria-pressed:bg-brand-500');
  });

  it('shows a discount and an old price only when the product has them', () => {
    const plain = element(create()).textContent;
    expect(plain).not.toContain('%');
    expect(element(create()).querySelector('del')).toBeNull();

    const reduced = element(create({ compare_at_price: '800.00', discount_percent: 19 }));
    expect(reduced.textContent).toContain('19%');
    expect(reduced.querySelector('del')?.textContent).toContain('800');
  });

  it('renders editorial luxury card layout with title, price, and rating', () => {
    const card = element(create({ avg_rating: '4.6', review_count: 12 }));
    expect(card.textContent).toContain('650');
    expect(card.textContent).toContain('Cotton Bra');
    expect(card.textContent).toContain('4.6');
  });

  it('writes the name, the discount and the rating in Bangla', () => {
    TestBed.inject(I18nStore).set('bn');
    const card = element(
      create({
        compare_at_price: '800.00',
        discount_percent: 19,
        avg_rating: '4.6',
        review_count: 2,
      }),
    );
    expect(card.textContent).toContain('কটন ব্রা');
    expect(card.textContent).toContain('-১৯%');
    expect(card.textContent).toContain('৪.৬');
  });

  it('says when a product is sold out and offers no cart button', () => {
    const card = element(create({ in_stock: false }));
    expect(card.textContent).toContain('Out of stock');
    expect(button(card, 'Quick add Cotton Bra')).toBeNull();
  });

  it('has one link, named after the product, and no button inside it', () => {
    const links = [...element(create()).querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/product/cotton-bra']);
    expect(links[0].textContent?.trim()).toBe('Cotton Bra');
    expect(links[0].querySelector('button')).toBeNull();
  });
});
