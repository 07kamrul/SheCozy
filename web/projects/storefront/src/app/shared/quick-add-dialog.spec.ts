import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { ProductDetail } from '../core/api.types';
import { CartStore } from '../core/cart.store';
import { I18nStore } from '../core/i18n.store';
import { QuickAddDialogComponent } from './quick-add-dialog';
import { QuickAddStore } from './quick-add.store';

const value = (id: number, label: string, color_hex: string | null = null) => ({
  id,
  value: label,
  label_en: label,
  label_bn: null,
  color_hex,
});
const PRODUCT = {
  id: 1,
  slug: 'lace-bra',
  name_en: 'Lace Bra',
  name_bn: null,
  unit: 'pcs',
  price_min: '850.00',
  attributes: [
    {
      id: 1,
      code: 'size',
      name_en: 'Size',
      name_bn: null,
      display: 'button',
      values: [value(10, '34B')],
    },
    {
      id: 2,
      code: 'color',
      name_en: 'Color',
      name_bn: null,
      display: 'swatch',
      values: [value(20, 'Rose', '#C2556F'), value(21, 'Ivory', '#FFFFF0')],
    },
  ],
  images: [
    { id: 1, url: '/media/rose.webp', alt: null, color_value_id: 20 },
    { id: 2, url: '/media/ivory.webp', alt: null, color_value_id: 21 },
  ],
  variants: [
    { id: 5, in_stock: true, available: 4, price: '850.00', value_ids: [10, 20] },
    { id: 6, in_stock: true, available: 2, price: '900.00', value_ids: [10, 21] },
  ],
} as unknown as ProductDetail;

describe('QuickAddDialogComponent', () => {
  const product = signal<ProductDetail | null>(null);
  const store = { product, close: vi.fn(() => product.set(null)) };
  const cart = {
    add: vi.fn(() => Promise.resolve(true)),
    busy: signal(false),
    drawerOpen: signal(true),
  };

  beforeEach(() => {
    product.set(PRODUCT);
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: QuickAddStore, useValue: store },
        { provide: CartStore, useValue: cart },
      ],
    });
  });

  function create(): ComponentFixture<QuickAddDialogComponent> {
    const fixture = TestBed.createComponent(QuickAddDialogComponent);
    fixture.detectChanges();
    return fixture;
  }
  const element = (fixture: ComponentFixture<QuickAddDialogComponent>): HTMLElement =>
    fixture.nativeElement as HTMLElement;
  const click = (fixture: ComponentFixture<QuickAddDialogComponent>, name: string): void => {
    const button = [...element(fixture).querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === name,
    );
    if (!button) throw new Error(`no button "${name}"`);
    button.click();
    fixture.detectChanges();
  };

  it('shows the photo and price of the chosen colour', () => {
    const fixture = create();
    click(fixture, 'Ivory');
    expect(element(fixture).querySelector('img')?.getAttribute('src')).toBe('/media/ivory.webp');
    expect(element(fixture).textContent).toContain('900');
  });

  it('adds the chosen option with its quantity, then closes', async () => {
    const fixture = create();
    click(fixture, 'Rose');
    click(fixture, 'One more');
    click(fixture, 'Add to bag');
    await fixture.whenStable();
    expect(cart.add).toHaveBeenCalledWith(5, 2);
    expect(store.close).toHaveBeenCalled();
  });

  it('says how many there are', () => {
    const fixture = create();
    click(fixture, 'Rose');
    expect(element(fixture).textContent).toContain('(4 available)');

    TestBed.inject(I18nStore).set('bn');
    fixture.detectChanges();

    expect(element(fixture).textContent).toContain('(৪টি স্টকে আছে)');
  });

  it('goes on to the checkout with "Buy now"', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = create();
    click(fixture, 'Rose');
    click(fixture, 'Buy now');
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/checkout']);
    expect(cart.drawerOpen()).toBe(false);
  });

  it('starts again at one piece when another option is chosen', () => {
    const fixture = create();
    click(fixture, 'Rose');
    click(fixture, 'One more');
    click(fixture, 'Ivory');
    expect(element(fixture).querySelector('sc-qty-stepper span[aria-live]')?.textContent).toBe('1');
  });
});
