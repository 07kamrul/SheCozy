import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { ProductDetail } from '../../core/api.types';
import { CartStore } from '../../core/cart.store';
import { CompareStore } from '../../core/compare.store';
import { DeliveryStore } from '../../core/delivery.store';
import { I18nStore } from '../../core/i18n.store';
import { PageContext } from '../../core/page-context';
import { DEFAULT_SETTINGS, SettingsStore } from '../../core/settings.store';
import { WishlistStore } from '../../core/wishlist.store';
import { BuyBoxComponent } from './buy-box';

const value = (id: number, label: string) => ({
  id,
  value: label,
  label_en: label,
  label_bn: null,
  color_hex: null,
});
const variant = (id: number, price: string, available: number, value_ids: number[]) => ({
  id,
  sku: `SKU-${id}`,
  label: '',
  price,
  compare_at_price: null,
  available,
  in_stock: available > 0,
  value_ids,
});
const PRODUCT = {
  id: 7,
  slug: 'lace-bra',
  name_en: 'Lace Bra',
  name_bn: 'লেস ব্রা',
  short_description: null,
  brand: null,
  unit: 'pcs',
  categories: [],
  attributes: [
    {
      id: 1,
      code: 'size',
      name_en: 'Size',
      name_bn: null,
      display: 'button',
      values: [value(10, '34B'), value(11, '36B'), value(12, '38B')],
    },
    {
      id: 2,
      code: 'color',
      name_en: 'Color',
      name_bn: null,
      display: 'button',
      values: [value(20, 'Rose')],
    },
  ],
  variants: [
    variant(5, '850.00', 2, [10, 20]),
    variant(6, '900.00', 40, [11, 20]),
    variant(8, '900.00', 0, [12, 20]),
  ],
  price_min: '850.00',
  price_max: '900.00',
  compare_at_price: null,
  in_stock: true,
  avg_rating: '4.5',
  review_count: 2,
  view_count: 120,
  active_viewers: 1,
  size_chart: null,
} as unknown as ProductDetail;

describe('BuyBoxComponent', () => {
  const drawerOpen = signal(false);
  const cart = {
    // As the real store does: a successful add opens the bag drawer.
    add: vi.fn(() => {
      drawerOpen.set(true);
      return Promise.resolve(true);
    }),
    busy: signal(false),
    drawerOpen,
  };
  const wishlist = { ids: signal(new Set<number>()), toggle: vi.fn(() => Promise.resolve()) };
  const settings = signal(DEFAULT_SETTINGS);

  beforeEach(() => {
    vi.clearAllMocks();
    cart.busy.set(false);
    drawerOpen.set(false);
    settings.set(DEFAULT_SETTINGS);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CartStore, useValue: cart },
        { provide: WishlistStore, useValue: wishlist },
        { provide: CompareStore, useValue: { ids: signal([]), toggle: vi.fn() } },
        { provide: SettingsStore, useValue: { settings } },
        { provide: DeliveryStore, useValue: { days: signal(null), zones: signal([]) } },
      ],
    });
  });

  async function create(change: Partial<ProductDetail> = {}): Promise<HTMLElement> {
    fixture = TestBed.createComponent(BuyBoxComponent);
    fixture.componentRef.setInput('product', { ...PRODUCT, ...change });
    fixture.componentRef.setInput('selection', { 2: 20 });
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }
  let fixture: ComponentFixture<BuyBoxComponent>;
  const find = (within: Element, name: string): HTMLButtonElement | undefined =>
    [...within.querySelectorAll('button')].find(
      (button) =>
        (button.getAttribute('aria-label') ?? button.textContent ?? '')
          .replace(/—.*/s, '') // the price beside "Add to bag"
          .trim() === name,
    );
  async function press(within: Element, name: string): Promise<void> {
    const button = find(within, name);
    if (!button) throw new Error(`no button "${name}"`);
    button.click();
    await fixture.whenStable();
  }
  const orderLink = (box: HTMLElement): HTMLAnchorElement | null =>
    box.querySelector('a.btn-whatsapp');
  const orderText = (box: HTMLElement): string => {
    const { origin, pathname, searchParams } = new URL(orderLink(box)!.href);
    expect(origin + pathname).toBe('https://wa.me/8801712345678');
    return searchParams.get('text') ?? '';
  };

  it('shows the price range until a size is chosen, then the price of that one', async () => {
    const box = await create();
    expect(box.textContent).toContain('৳850 – ৳900');
    await press(box, '36B');
    expect(box.textContent).not.toContain('৳850');
    expect(box.textContent).toContain('SKU-6');
  });

  it('says how much is saved only when there was a higher price', async () => {
    expect((await create()).textContent).not.toContain('Save');
    expect((await create({ compare_at_price: '1000.00' })).textContent).toContain('Save 15%');
  });

  it('leaves out a saving that rounds to nothing', async () => {
    expect((await create({ compare_at_price: '851.00' })).textContent).not.toContain('Save');
  });

  it('colours the heart of a saved product, and only then', async () => {
    const box = await create();
    const heart = find(box, 'Add to wishlist')!;
    expect(heart.getAttribute('aria-pressed')).toBe('false');
    expect(heart.classList.contains('text-brand-500')).toBe(false);

    wishlist.ids.set(new Set([PRODUCT.id]));
    await fixture.whenStable();
    expect(heart.getAttribute('aria-pressed')).toBe('true');
    expect(heart.classList.contains('text-brand-500')).toBe(true);
    wishlist.ids.set(new Set());
  });

  it('adds to the bag and leaves the shopper on the product, with the bag drawer open', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const box = await create();
    await press(box, '36B');
    await press(box, 'One more');
    await press(box, 'Add to bag');
    expect(cart.add).toHaveBeenCalledWith(6, 2);
    expect(navigate).not.toHaveBeenCalled();
    expect(cart.drawerOpen()).toBe(true);
  });

  it('asks for a missing size first and then goes on with what was pressed', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const box = await create();
    await press(box, 'Buy now');
    expect(cart.add).not.toHaveBeenCalled();
    const dialog = box.querySelector('[role=dialog]')!;
    expect(dialog.textContent).toContain('Please select Size before continuing.');

    await press(dialog, '34B');
    await press(dialog, 'Buy now');
    expect(cart.add).toHaveBeenCalledWith(5, 1);
    expect(box.querySelector('[role=dialog]')).toBeNull();
    expect(cart.drawerOpen()).toBe(false); // checkout comes up without the drawer over it
    expect(navigate).toHaveBeenCalledWith(['/checkout']);
  });

  it('adds the item once when the button is tapped twice', async () => {
    const box = await create();
    await press(box, 'Add to bag');
    await press(box.querySelector('[role=dialog]')!, '34B');
    cart.add.mockImplementationOnce(() => {
      cart.busy.set(true);
      return new Promise<boolean>(() => undefined);
    });
    const confirm = find(box.querySelector('[role=dialog]')!, 'Add to bag')!;
    confirm.click();
    confirm.click();
    expect(cart.add).toHaveBeenCalledTimes(1);
  });

  it('warns about low stock only from the real number', async () => {
    const box = await create();
    await press(box, '36B');
    expect(box.textContent).not.toContain('left in stock');
    await press(box, '34B');
    expect(box.textContent).toContain('Only 2 left in stock');
  });

  it('offers a message instead of the buttons when the chosen size is sold out', async () => {
    settings.set({ ...DEFAULT_SETTINGS, whatsapp_number: '01712345678' });
    const box = await create();
    await press(box, '38B (out of stock)');
    expect(box.querySelector('sc-stock-alert')).not.toBeNull();
    expect(find(box, 'Buy now')).toBeUndefined();
    expect(orderLink(box)).toBeNull();
  });

  it('has no WhatsApp button until the shop saves a number', async () => {
    expect(orderLink(await create())).toBeNull();
    expect(TestBed.inject(PageContext).hasOrderButton()).toBe(false);
  });

  it('lets the floating chat button know when it has one of its own', async () => {
    settings.set({ ...DEFAULT_SETTINGS, whatsapp_number: '01712345678' });
    const page = TestBed.inject(PageContext);
    const box = await create();
    expect(page.hasOrderButton()).toBe(true);
    await press(box, '38B (out of stock)');
    expect(page.hasOrderButton()).toBe(false);
    await press(box, '34B');
    expect(page.hasOrderButton()).toBe(true);
    fixture.destroy();
    expect(page.hasOrderButton()).toBe(false);
  });

  it('fills the WhatsApp message with the product, the choice and the link', async () => {
    settings.set({ ...DEFAULT_SETTINGS, whatsapp_number: '01712345678' });
    const box = await create();
    expect(orderText(box)).toContain('Lace Bra');
    expect(orderText(box)).toContain('/product/lace-bra');
    await press(box, '34B');
    expect(orderText(box)).toContain('Size: 34B, Color: Rose');
  });

  it('counts the viewers only when the shopper is not the only one', async () => {
    expect((await create()).textContent).not.toContain('viewing now');
    expect((await create({ active_viewers: 3 })).textContent).toContain('3 people viewing now');
  });

  it('writes stock, viewers and the promises of the shop in Bangla', async () => {
    TestBed.inject(I18nStore).set('bn');
    const box = await create({ active_viewers: 3 });
    await press(box, '36B');
    const text = box.textContent?.replace(/\s+/g, ' ');
    expect(text).toContain('(৪০টি স্টকে আছে)');
    expect(text).toContain('৩ জন এখন দেখছেন');
    expect(text).toContain('১২০ বার দেখা হয়েছে');
    expect(text).toContain('১০০% গোপনীয়, সাধারণ বাক্সে ডেলিভারি');
  });

  it('brings the shopper back to the product after signing in to save it', async () => {
    await press(await create(), 'Add to wishlist');
    expect(wishlist.toggle).toHaveBeenCalledWith(7, '/product/lace-bra');
  });
});
