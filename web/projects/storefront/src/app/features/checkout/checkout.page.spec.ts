import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { AffiliateRef } from '../../core/affiliate-ref';
import { Analytics } from '../../core/analytics.service';
import { ApiFailure } from '../../core/api';
import { Address, Cart, Quote } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { I18nStore } from '../../core/i18n.store';
import {
  AccountService,
  LocationService,
  OrderService,
  PlaceOrderInput,
} from '../../core/services';
import { CheckoutPage } from './checkout.page';

const BAG = {
  items: [
    {
      id: 1,
      variant_id: 1,
      product_name: 'Lace Bra',
      variant_label: '34B',
      qty: 1,
      available: 3,
      sibling_variants: [
        { id: 1, label: '34B', size: '34B', color: null, price: '650.00', available: 3, in_stock: true },
        { id: 2, label: '36B', size: '36B', color: null, price: '650.00', available: 1, in_stock: true },
      ],
    },
  ],
  subtotal: '650.00',
  coupon_code: null,
} as unknown as Cart;
const QUOTE: Quote = {
  subtotal: '650.00',
  discount_total: '0.00',
  shipping_fee: '70.00',
  grand_total: '720.00',
  coupon_code: null,
  coupon_error: null,
  zone: 'Inside Dhaka',
  est_days_min: 1,
  est_days_max: 2,
  requires_otp: false,
};

describe('CheckoutPage', () => {
  let fixture: ComponentFixture<CheckoutPage>;
  const placeOrder = vi.fn();
  const setVariant = vi.fn();
  const quote = vi.fn();

  beforeEach(async () => {
    vi.resetAllMocks();
    quote.mockReturnValue(of(QUOTE));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => null, isLoggedIn: () => false } },
        { provide: CartStore, useValue: { cart: signal(BAG), busy: () => false, setVariant } },
        { provide: AccountService, useValue: {} },
        { provide: AffiliateRef, useValue: { code: () => null } },
        { provide: Analytics, useValue: { track: vi.fn() } },
        {
          provide: OrderService,
          useValue: { quote, place: placeOrder, paymentMethods: () => of(['cod']) },
        },
        {
          provide: LocationService,
          useValue: {
            divisions: () => of([{ id: 1, name_en: 'Dhaka', name_bn: 'ঢাকা' }]),
            districts: () => of([{ id: 11, name_en: 'Dhaka', name_bn: 'ঢাকা' }]),
            areas: () =>
              of([{ id: 111, name_en: 'Mirpur', name_bn: 'মিরপুর', shipping_zone_id: 1 }]),
            shippingZones: () => of([]),
          },
        },
      ],
    });
    TestBed.inject(I18nStore).set('bn');
    fixture = TestBed.createComponent(CheckoutPage);
    await fixture.whenStable();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const costs = (): string[] =>
    [...root().querySelectorAll('aside dt')].map((dt) =>
      dt.textContent!.replace(/\s+/g, ' ').trim(),
    );

  it('names the costs in Bangla before and after the area is known', async () => {
    expect(costs()).toEqual(['সাব-টোটাল', 'ডেলিভারি চার্জ']);
    for (const value of ['1', '11', '111']) {
      const list = [...root().querySelectorAll('sc-area-picker select')].find(
        (select) => !(select as HTMLSelectElement).value,
      ) as HTMLSelectElement;
      list.value = value;
      list.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    }
    expect(costs()).toEqual(['সাব-টোটাল', 'ডেলিভারি চার্জ', 'টোটাল']);
  });

  function type(selector: string, value: string): void {
    const field = root().querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  it('never orders to an area that the shopper did not choose', async () => {
    root().querySelectorAll<HTMLInputElement>('input[name="checkoutZone"]')[1].click();
    await fixture.whenStable();
    expect(quote.mock.lastCall![0]).toBe(111); // enough for the delivery charge
    type('input[autocomplete="name"]', 'Mitu');
    type('input[type="tel"]', '01812345678');
    type('textarea[autocomplete="street-address"]', 'House 5, Zindabazar, Sylhet');
    root()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();

    expect(placeOrder).not.toHaveBeenCalled();
    expect(root().querySelector('sc-area-picker [role="alert"]')).toBeTruthy();
  });

  it('shows the size that is in the bag again when it could not be changed', async () => {
    setVariant.mockResolvedValue(false);
    const sizes = root().querySelector<HTMLSelectElement>('select[aria-label="Size"]')!;
    sizes.value = '36B';
    sizes.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(setVariant).toHaveBeenCalledWith(1, 2);
    expect(sizes.value).toBe('34B');
  });
});

describe('CheckoutPage for a shopper with a saved address in Dhaka', () => {
  const HOME: Address = {
    id: 7,
    label: 'Home',
    recipient_name: 'Test Shopper',
    phone: '+8801712345678',
    area_id: 111,
    address_line: 'House 1, Mirpur 10',
    landmark: 'Near the mosque',
    is_default: true,
  };
  const PLACED = {
    order: { code: 'SC100001', payment_method: 'cod', payment_status: 'unpaid' },
    payment_action: null,
  };
  const place = vi.fn((_input: PlaceOrderInput, _key: string): Observable<typeof PLACED> =>
    of(PLACED),
  );
  let openPage: ReturnType<typeof vi.fn>;
  const emptyBag = vi.fn();
  let fixture: ComponentFixture<CheckoutPage>;

  beforeEach(async () => {
    vi.clearAllMocks();
    const user = { full_name: HOME.recipient_name, phone: HOME.phone, email: null };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => user, isLoggedIn: () => true } },
        {
          provide: CartStore,
          useValue: { cart: signal(BAG), busy: () => false, reset: emptyBag },
        },
        { provide: AccountService, useValue: { addresses: () => of([HOME]) } },
        { provide: AffiliateRef, useValue: { code: () => null } },
        { provide: Analytics, useValue: { track: vi.fn() } },
        {
          provide: OrderService,
          useValue: { quote: () => of(QUOTE), place, paymentMethods: () => of(['cod', 'bkash']) },
        },
        {
          provide: LocationService,
          useValue: {
            divisions: () => of([{ id: 2, name_en: 'Sylhet', name_bn: 'সিলেট' }]),
            districts: () => of([{ id: 21, name_en: 'Sylhet', name_bn: 'সিলেট' }]),
            areas: () => of([{ id: 222, name_en: 'Zindabazar', name_bn: 'জিন্দাবাজার' }]),
            shippingZones: () => of([]),
          },
        },
      ],
    });
    openPage = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true) as never;
    fixture = TestBed.createComponent(CheckoutPage);
    await fixture.whenStable();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const areaLists = (): HTMLSelectElement[] => [
    ...root().querySelectorAll<HTMLSelectElement>('sc-area-picker select'),
  ];
  async function paste(text: string): Promise<void> {
    const box = root().querySelector<HTMLTextAreaElement>('#autofill-text')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    root().querySelector<HTMLButtonElement>('sc-autofill-box button')!.click();
    await fixture.whenStable();
  }
  async function confirm(): Promise<void> {
    root()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  }

  it('asks for the area of a pasted address and sends that one', async () => {
    expect(areaLists()).toHaveLength(0); // the saved address already has one
    await paste('Name: Mitu\nPhone: 01812345678\nAddress: House 5, Zindabazar, Sylhet');
    expect(areaLists()).toHaveLength(3);
    await confirm();
    expect(place).not.toHaveBeenCalled();

    for (const [index, id] of [2, 21, 222].entries()) {
      areaLists()[index].value = String(id);
      areaLists()[index].dispatchEvent(new Event('change'));
      await fixture.whenStable();
    }
    await confirm();
    expect(place.mock.lastCall![0].address).toEqual({
      area_id: 222,
      address_line: 'House 5, Zindabazar, Sylhet',
      landmark: null,
    });
  });

  it('keeps the saved address when only a name and a number are pasted', async () => {
    await paste('Name: Mitu\nPhone: 01812345678');
    await confirm();
    const sent = place.mock.lastCall![0];
    expect(sent.customer).toMatchObject({ name: 'Mitu', phone: '+8801812345678' });
    expect(sent.address).toEqual({
      area_id: HOME.area_id,
      address_line: HOME.address_line,
      landmark: HOME.landmark,
    });
  });

  it('opens the confirmation of the new order and empties the bag', async () => {
    await confirm();
    expect(openPage.mock.lastCall![0]).toBe('/order/SC100001/success');
    expect(emptyBag).toHaveBeenCalledOnce();
  });

  it('leads to the payment of a bKash order whose answer got lost, though cash is chosen now', async () => {
    const refused = new ApiFailure('ORDER_ALREADY_PLACED', 'Already placed', 409, {
      order_code: 'SC100004',
      status: 'pending',
      payment_method: 'bkash',
      payment_status: 'pending',
    });
    place.mockReturnValueOnce(throwError(() => refused));
    await confirm();
    expect(place.mock.lastCall![0].payment_method).toBe('cod');
    expect(openPage.mock.lastCall![0]).toBe('/payment/result?code=SC100004&status=unknown');
    expect(emptyBag).toHaveBeenCalledOnce();
  });

  it('uses one key for every try, also after the address changed, so nothing is ordered twice', async () => {
    place.mockReturnValueOnce(throwError(() => new ApiFailure('NETWORK', 'No answer', 0)));
    await confirm();
    await paste('Name: Mitu\nPhone: 01812345678');
    await confirm();

    const [first, second] = place.mock.calls.map(([, key]) => key);
    expect(place).toHaveBeenCalledTimes(2);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('keeps the bag when an order is refused for another reason', async () => {
    place.mockReturnValueOnce(throwError(() => new ApiFailure('OUT_OF_STOCK', 'Sold out', 409)));
    await confirm();
    expect(openPage).not.toHaveBeenCalled();
    expect(emptyBag).not.toHaveBeenCalled();
  });
});
