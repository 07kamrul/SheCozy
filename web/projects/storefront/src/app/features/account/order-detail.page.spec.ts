import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of } from 'rxjs';

import { Order, OrderItem } from '../../core/api.types';
import { CartStore } from '../../core/cart.store';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService, LocationService, OrderService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { wordsOf } from '../../testing/words-of';
import { OrderDetailPage } from './order-detail.page';

const item = (variant_id: number, qty: number): OrderItem => ({
  id: variant_id * 10,
  variant_id,
  product_name: `Bra ${variant_id}`,
  product_slug: `bra-${variant_id}`,
  variant_label: '34B',
  sku: `SC-${variant_id}`,
  image_url: null,
  unit_price: '650.00',
  qty,
  line_total: String(650 * qty),
});
const ORDER: Order = {
  code: 'SC100123',
  status: 'delivered',
  payment_status: 'paid',
  payment_method: 'cod',
  customer_name: 'Test Shopper',
  phone: '+8801712345678',
  address_text: 'House 4, Road 7, Mirpur, Dhaka, Dhaka',
  subtotal: '1950.00',
  discount_total: '0.00',
  shipping_fee: '70.00',
  grand_total: '2020.00',
  coupon_code: null,
  created_at: '2026-01-05T04:30:00Z',
  items: [item(5, 2), item(6, 1)],
  history: [],
  shipments: [],
};

describe('OrderDetailPage', () => {
  const cart = { add: vi.fn<CartStore['add']>(), busy: () => false };
  const orders = {
    myOrder: vi.fn(() => of(ORDER)),
    cancel: vi.fn((): Observable<Order> => of(ORDER)),
  };
  let fixture: ComponentFixture<OrderDetailPage>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OrderService, useValue: orders },
        { provide: CatalogService, useValue: {} },
        { provide: CartStore, useValue: cart },
        { provide: LocationService, useValue: { shippingZones: () => of([]) } },
      ],
    });
  });

  async function open(order: Order): Promise<void> {
    orders.myOrder.mockReturnValue(of(order));
    fixture = TestBed.createComponent(OrderDetailPage);
    fixture.componentRef.setInput('code', order.code);
    await fixture.whenStable();
  }
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const buttons = (name: string): HTMLButtonElement[] =>
    [...root().querySelectorAll('button')].filter((b) => b.textContent?.trim() === name);
  function press(name: string): void {
    buttons(name)[0].click();
  }

  it('says in Bangla what was ordered, where it goes and how it is paid', async () => {
    TestBed.inject(I18nStore).set('bn');
    const bra = {
      ...item(5, 2),
      product_name_bn: 'ব্রা ৫',
      variant_label: '34B / Rose',
      variant_label_bn: '34B / গোলাপি',
    };
    const address_text_bn = 'House 4, Road 7, মিরপুর, ঢাকা, ঢাকা';
    await open({ ...ORDER, items: [bra], address_text_bn });

    expect(wordsOf(root().querySelector('h1'))).toBe('অর্ডার SC100123');
    expect(wordsOf(root().querySelector('aside'))).toContain(address_text_bn);
    expect(wordsOf(root().querySelector('sc-order-items li'))).toBe(
      'ব্রা ৫ 34B / গোলাপি · ৳৬৫০ × ২ ৳১,৩০০',
    );
    expect(wordsOf(root().querySelector('aside p'))).toBe('ক্যাশ অন ডেলিভারি · পরিশোধিত');
    expect(buttons('আবার অর্ডার করুন')).toHaveLength(1);
  });

  describe('the forms to cancel, return and review', () => {
    const CONFIRMED: Order = { ...ORDER, status: 'confirmed' };
    const JUST_DELIVERED: Order = {
      ...ORDER,
      history: [
        {
          from_status: 'shipped',
          to_status: 'delivered',
          note: null,
          created_at: new Date().toISOString(),
        },
      ],
    };
    const focused = (): string | undefined => document.activeElement?.textContent?.trim();
    async function pressAndWait(name: string): Promise<void> {
      press(name);
      await fixture.whenStable();
    }

    it.each([
      ['Cancel order', CONFIRMED, 'Cancel this order?'],
      ['Request return or exchange', JUST_DELIVERED, 'Return or exchange'],
      ['Write a review', JUST_DELIVERED, 'Review Bra 5'],
    ])('"%s" brings its form into view and moves the focus there', async (name, order, title) => {
      await open(order);
      expect(window.scrollTo).not.toHaveBeenCalled();
      await pressAndWait(name);
      expect(focused()).toBe(title);
      expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    });

    it('brings a form that is already open into view again', async () => {
      await open(CONFIRMED);
      await pressAndWait('Cancel order');
      buttons('Reorder items')[0].focus();
      vi.mocked(window.scrollTo).mockClear();

      await pressAndWait('Cancel order');
      expect(focused()).toBe('Cancel this order?');
      expect(window.scrollTo).toHaveBeenCalledOnce();
    });

    it.each([
      ['Cancel order', CONFIRMED, 'Keep order'],
      ['Request return or exchange', JUST_DELIVERED, 'Close'],
    ])('"%s" gets the focus back when its form is closed', async (name, order, close) => {
      await open(order);
      await pressAndWait(name);
      await pressAndWait(close);
      expect(root().querySelector('form')).toBeNull();
      expect(focused()).toBe(name);
    });

    it('gives the focus back to the review button of the same item', async () => {
      await open(JUST_DELIVERED);
      buttons('Write a review')[1].click();
      await fixture.whenStable();
      expect(focused()).toBe('Review Bra 6');

      await pressAndWait('Close');
      expect(document.activeElement).toBe(buttons('Write a review')[1]);
    });

    async function cancelBecause(text: string): Promise<void> {
      await open(CONFIRMED);
      await pressAndWait('Cancel order');
      const reason = root().querySelector<HTMLInputElement>('form input')!;
      reason.value = text;
      reason.dispatchEvent(new Event('input'));
      vi.mocked(window.scrollTo).mockClear();
      root()
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { cancelable: true }));
      await fixture.whenStable();
    }

    it('moves the focus to the order once it is cancelled', async () => {
      await cancelBecause('Wrong size');
      expect(orders.cancel).toHaveBeenCalledWith(ORDER.code, 'Wrong size');
      expect(focused()).toBe(`Order ${ORDER.code}`);
      expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    });

    it('only says that it worked when the shopper is on another page by then', async () => {
      const answer = new Subject<Order>();
      orders.cancel.mockReturnValueOnce(answer);
      await cancelBecause('Wrong size');
      fixture.destroy();

      answer.next(ORDER);
      await new Promise((done) => setTimeout(done));
      const messages = TestBed.inject(Toasts).items();
      expect(messages.map(({ text }) => text)).toEqual(['Your order has been cancelled.']);
      expect(window.scrollTo).not.toHaveBeenCalled(); // that would move the other page
    });

    it('leaves out the option of an item that has none', async () => {
      const text = (selector: string): string | undefined =>
        root().querySelector(selector)?.textContent?.trim();
      await open({ ...JUST_DELIVERED, items: [{ ...item(5, 2), variant_label: '' }] });
      expect(text('sc-order-items li p')).toBe('৳650 × 2');

      await pressAndWait('Request return or exchange');
      expect(text('form li span')).toBe('Bra 5');
    });

    it('takes no longer reason for cancelling than the server does', async () => {
      await open(CONFIRMED);
      await pressAndWait('Cancel order');
      expect(root().querySelector<HTMLInputElement>('form input')!.maxLength).toBe(255);
    });

    it('still shows the reason it will send when the return form is opened again', async () => {
      const reason = (): HTMLSelectElement => root().querySelectorAll('select')[1];
      await open(JUST_DELIVERED);
      await pressAndWait('Request return or exchange');
      reason().value = 'damaged';
      reason().dispatchEvent(new Event('change'));

      await pressAndWait('Close');
      await pressAndWait('Request return or exchange');
      expect(reason().value).toBe('damaged');
    });
  });

  describe('Reorder items', () => {
    beforeEach(() => open(ORDER));

    it('puts each item in the bag, only after the one before it', async () => {
      let finishFirst!: (added: boolean) => void;
      cart.add.mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)));
      cart.add.mockResolvedValue(true);

      press('Reorder items');
      await fixture.whenStable();
      expect(cart.add.mock.calls).toEqual([[5, 2]]);

      finishFirst(true);
      await vi.waitFor(() => expect(cart.add.mock.calls).toEqual([[5, 2], [6, 1]]));
    });

    it('goes on with the next item when one is sold out', async () => {
      cart.add.mockResolvedValueOnce(false).mockResolvedValue(true);
      press('Reorder items');
      await vi.waitFor(() => expect(cart.add).toHaveBeenCalledWith(6, 1));
    });
  });
});
