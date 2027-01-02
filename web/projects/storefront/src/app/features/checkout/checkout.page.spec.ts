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
import { wordsOf } from '../../testing/words-of';
import { CheckoutPage } from './checkout.page';

const BAG = {
  items: [
    {
      id: 1,
      variant_id: 1,
      product_name: 'Lace Bra',
      product_name_bn: 'লেইস ব্রা',
      variant_label: '34B',
      qty: 1,
      available: 3,
      warning: 'Only 1 left',
      warning_bn: 'মাত্র ১টি আছে',
      sibling_variants: [
        {
          id: 1,
          label: '34B',
          size: '34B',
          color: null,
          price: '650.00',
          available: 3,
          in_stock: true,
        },
        {
          id: 2,
          label: '36B',
          size: '36B',
          color: null,
          price: '650.00',
          available: 1,
          in_stock: true,
        },
      ],
    },
  ],
  subtotal: '650.00',
  discount: '0.00',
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
  const applyCoupon = vi.fn();

  beforeEach(async () => {
    vi.resetAllMocks();
    quote.mockReturnValue(of(QUOTE));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthStore,
          useValue: {
            user: () => null,
            isLoggedIn: () => false,
            requestOtp: () => of({ debug_code: null }),
          },
        },
        {
          provide: CartStore,
          useValue: { cart: signal(BAG), busy: () => false, setVariant, applyCoupon },
        },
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
    // Focus only works on a page that is in the document.
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  afterEach(() => root().remove());
  const costs = (): string[] =>
    [...root().querySelectorAll('aside dt')].map((dt) =>
      dt.textContent!.replace(/\s+/g, ' ').trim(),
    );

  it('names the costs in Bangla before and after the area is known', async () => {
    expect(costs()).toEqual(['সাবটোটাল', 'ডেলিভারি চার্জ']);
    await chooseArea();
    expect(costs()).toEqual(['সাবটোটাল', 'ডেলিভারি চার্জ', 'সর্বমোট']);
  });

  it('describes what is in the bag in Bangla, with the sizes as they are', () => {
    expect(wordsOf(root().querySelector('#order-summary li'))).toBe(
      'লেইস ব্রা সাইজ: 34B সাইজ: 36B − ১ + মাত্র ১টি আছে',
    );
  });

  // The courier and the payment company get them, so the page must not promise that nobody does.
  it.each([
    ['en', 'We use your details only for your order and its delivery.'],
    ['bn', 'আপনার তথ্য শুধু অর্ডার ও ডেলিভারির কাজে ব্যবহার করা হয়।'],
  ] as const)('says what the details are used for (%s)', async (language, use) => {
    TestBed.inject(I18nStore).set(language);
    await fixture.whenStable();

    expect(wordsOf(root().querySelector('aside'))).toContain(use);
  });

  it('says in Bangla why a coupon does not count', async () => {
    const problem = { coupon_error: 'This coupon has expired', coupon_error_bn: 'মেয়াদ শেষ।' };
    quote.mockReturnValue(of({ ...QUOTE, ...problem }));
    await chooseArea();
    expect(wordsOf(root().querySelector('aside dl + p'))).toBe('মেয়াদ শেষ।');
  });

  async function chooseArea(): Promise<void> {
    for (const value of ['1', '11', '111']) {
      const list = [...root().querySelectorAll('sc-area-picker select')].find(
        (select) => !(select as HTMLSelectElement).value,
      ) as HTMLSelectElement;
      list.value = value;
      list.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    }
  }

  function type(selector: string, value: string): void {
    const field = root().querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  it('moves to the first field that is wrong', async () => {
    root()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();

    expect(document.activeElement).toBe(root().querySelector('input[autocomplete="name"]'));
    expect(root().querySelector('.field-error')!.textContent).toContain('আপনার পুরো নাম লিখুন');
  });

  it('moves to the code box when the order needs a code first', async () => {
    quote.mockReturnValue(of({ ...QUOTE, requires_otp: true }));
    type('input[autocomplete="name"]', 'Mitu');
    type('input[type="tel"]', '01812345678');
    type('textarea[autocomplete="street-address"]', 'House 5, Mirpur 10, Dhaka');
    await chooseArea();

    root()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();

    expect(placeOrder).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(root().querySelector('sc-otp-box input'));
  });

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

  const bar = (): string =>
    root().querySelector('[data-testid="checkout-bar"] button')!.textContent!.replace(/\s+/g, ' ');

  it('calls the amount in the bar a total only once the server has priced the order', async () => {
    expect(bar()).toContain('সাবটোটাল');
    expect(bar()).toContain('৬৫০');
    await chooseArea();
    expect(bar()).toContain('সর্বমোট');
    expect(bar()).toContain('৭২০');
  });

  it('shows the order summary from the bar without leaving the page', async () => {
    const summary = root().querySelector<HTMLElement>('#order-summary')!;
    const scroll = vi.fn();
    summary.scrollIntoView = scroll;

    root().querySelector<HTMLButtonElement>('[data-testid="checkout-bar"] button')!.click();

    expect(scroll).toHaveBeenCalled();
    expect(document.activeElement).toBe(summary);
    expect(root().querySelector('[data-testid="checkout-bar"] a')).toBeNull();
  });

  it('applies the coupon on Enter instead of sending the order', async () => {
    type('input[maxlength="40"]', 'eid10');
    await fixture.whenStable();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });

    root().querySelector('input[maxlength="40"]')!.dispatchEvent(enter);
    await fixture.whenStable();

    expect(enter.defaultPrevented).toBe(true);
    expect(applyCoupon).toHaveBeenCalledWith('EID10');
    expect(placeOrder).not.toHaveBeenCalled();
  });

  it('moves to the area list that is still empty', async () => {
    type('input[autocomplete="name"]', 'Mitu');
    type('input[type="tel"]', '01812345678');
    type('textarea[autocomplete="street-address"]', 'House 5, Mirpur 10, Dhaka');
    const division = root().querySelector<HTMLSelectElement>('sc-area-picker select')!;
    division.value = '1';
    division.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    root()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();

    expect(document.activeElement).toBe(root().querySelectorAll('sc-area-picker select')[1]);
  });

  it('shows the size that is in the bag again when it could not be changed', async () => {
    setVariant.mockResolvedValue(false);
    const sizes = root().querySelector<HTMLSelectElement>('select[aria-label="সাইজ"]')!;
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
