import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AffiliateRef } from '../../core/affiliate-ref';
import { ApiFailure } from '../../core/api';
import { ProductDetail, Quote } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService, LocationService, OrderService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { ImageSearchStore } from '../../shared/image-search/image-search.store';
import { wordsOf } from '../../testing/words-of';
import { AutofillBoxComponent } from './autofill-box';
import { OneClickOrderPage } from './one-click-order.page';
import { ProductFinderComponent } from './product-finder';

const BRA = {
  slug: 'bra',
  name_en: 'Lace Bra',
  name_bn: 'লেইস ব্রা',
  images: [],
  variants: [{ id: 5, label: '34B', price: '650.00', available: 3 }],
} as unknown as ProductDetail;

const zone = (id: number, code: string, name: string, base_fee: string) => ({
  id,
  code,
  name,
  base_fee,
  free_shipping_threshold: null,
  est_days_min: 1,
  est_days_max: 3,
});
const ZONES = [
  zone(1, 'inside_dhaka', 'Inside Dhaka', '70.00'),
  zone(2, 'suburban_dhaka', 'Dhaka Suburbs', '100.00'),
  zone(3, 'outside_dhaka', 'Outside Dhaka', '130.00'),
];

const place = (id: number, name_en: string) => ({ id, name_en, name_bn: name_en });
const area = (id: number, name_en: string, shipping_zone_id: number) => ({
  ...place(id, name_en),
  shipping_zone_id,
});
const MIRPUR = area(111, 'Mirpur', 1);
const UTTARA = area(112, 'Uttara', 1);
const TONGI = area(121, 'Tongi', 2);
const BEANIBAZAR = area(211, 'Beanibazar', 3);

const DIVISIONS = [place(1, 'Dhaka'), place(2, 'Sylhet')];
const DISTRICTS: Record<number, ReturnType<typeof place>[]> = {
  1: [place(11, 'Dhaka'), place(12, 'Gazipur')],
  2: [place(21, 'Sylhet')],
};
const AREAS: Record<number, ReturnType<typeof area>[]> = {
  11: [MIRPUR, UTTARA],
  12: [TONGI],
  21: [BEANIBAZAR],
};

function quoteFor(areaId: number, extra: Partial<Quote> = {}): Quote {
  const found = Object.values(AREAS)
    .flat()
    .find((a) => a.id === areaId)!;
  const { name, base_fee } = ZONES.find((z) => z.id === found.shipping_zone_id)!;
  return {
    subtotal: '650.00',
    discount_total: '0.00',
    shipping_fee: base_fee,
    grand_total: String(650 + Number(base_fee)),
    coupon_code: null,
    coupon_error: null,
    zone: name,
    est_days_min: 1,
    est_days_max: 3,
    requires_otp: false,
    ...extra,
  };
}

describe('OneClickOrderPage', () => {
  const orders = { quote: vi.fn(), place: vi.fn(), paymentMethods: () => of(['cod']) };
  const bag = { reset: vi.fn(), load: vi.fn() };
  let openPage: ReturnType<typeof vi.fn>;
  const auth = { user: () => null, requestOtp: vi.fn(), verifyCheckout: vi.fn() };
  const locations = {
    divisions: () => of(DIVISIONS),
    districts: (division: number) => of(DISTRICTS[division]),
    areas: vi.fn((district: number) => of(AREAS[district])),
    shippingZones: () => of(ZONES),
  };
  let fixture: ComponentFixture<OneClickOrderPage>;

  beforeEach(() => {
    vi.clearAllMocks();
    locations.areas.mockImplementation((district) => of(AREAS[district]));
    orders.quote.mockImplementation((areaId: number) => of(quoteFor(areaId)));
    orders.place.mockReturnValue(
      of({
        order: { code: 'SC1', payment_method: 'cod', payment_status: 'unpaid' },
        payment_action: null,
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OrderService, useValue: orders },
        { provide: AuthStore, useValue: auth },
        { provide: CartStore, useValue: bag },
        { provide: LocationService, useValue: locations },
        { provide: AffiliateRef, useValue: { code: () => null } },
        { provide: CatalogService, useValue: { suggest: () => of({ products: [] }) } },
        { provide: ImageSearchStore, useValue: {} },
      ],
    });
    openPage = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true) as never;
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const summary = (): string => root().querySelector('aside')!.textContent!.replace(/\s+/g, ' ');
  const lastToast = (): string | undefined => TestBed.inject(Toasts).items().at(-1)?.text;
  const radio = (label: string): HTMLInputElement =>
    [...root().querySelectorAll('label')]
      .find((l) => l.textContent?.includes(label) && l.querySelector('input[type=radio]'))!
      .querySelector('input')!;

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(OneClickOrderPage);
    await fixture.whenStable();
  }

  async function type(label: string, value: string): Promise<void> {
    const field = [...root().querySelectorAll('label')]
      .find((l) => l.textContent?.includes(label))!
      .querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function choose(label: string, value: number): Promise<void> {
    const list = [...root().querySelectorAll('label')]
      .find((l) => l.textContent?.includes(label) && l.querySelector('select'))!
      .querySelector('select')!;
    list.value = String(value);
    list.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  async function chooseArea(division: number, district: number, areaId: number): Promise<void> {
    await choose('Division', division);
    await choose('District', district);
    await choose('Area', areaId);
  }

  async function chooseZone(label: string): Promise<void> {
    radio(label).click();
    await fixture.whenStable();
  }

  async function addProduct(): Promise<void> {
    const finder = fixture.debugElement.query(By.directive(ProductFinderComponent));
    (finder.componentInstance as ProductFinderComponent).found.emit({ product: BRA, variantId: 5 });
    await fixture.whenStable();
  }

  async function paste(message: string): Promise<void> {
    const box = fixture.debugElement.query(By.directive(AutofillBoxComponent));
    (box.componentInstance as AutofillBoxComponent).filled.emit(message);
    await fixture.whenStable();
  }

  async function confirm(): Promise<void> {
    root()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  }

  /** Everything an order needs, except for the exact area. */
  async function fillIn(): Promise<void> {
    await open();
    await addProduct();
    await type('Full name', 'Test Shopper');
    await type('Mobile number', '01712345678');
    await type('Full address', 'House 4, Road 7');
  }

  describe('delivery area', () => {
    it('shows the delivery charge before the exact area is chosen', async () => {
      await fillIn();
      expect(summary()).toContain('৳70');
      await chooseZone('Outside Dhaka');
      expect(summary()).toContain('৳130');
    });

    it('asks for the exact area instead of ordering to one the shopper did not choose', async () => {
      await fillIn();
      await confirm();
      expect(orders.place).not.toHaveBeenCalled();
      expect(root().textContent).toContain('Please choose your division, district and area.');
      expect(lastToast()).toContain('delivery area');
    });

    it('sends the area that was chosen', async () => {
      await fillIn();
      await chooseArea(1, 11, UTTARA.id);
      await confirm();
      expect(orders.place).toHaveBeenCalledWith(
        expect.objectContaining({
          address: { area_id: UTTARA.id, address_line: 'House 4, Road 7', landmark: null },
          items: [{ variant_id: 5, qty: 1 }],
        }),
        expect.any(String),
      );
    });

    it('switches the shipping method to the one of the chosen area', async () => {
      await fillIn();
      await chooseArea(2, 21, BEANIBAZAR.id);
      expect(radio('Outside Dhaka').checked).toBe(true);
      expect(summary()).toContain('৳130');
    });

    it('selects no shipping method when the area has a charge of its own', async () => {
      await fillIn();
      await chooseArea(1, 12, TONGI.id);
      expect(radio('Inside Dhaka').checked).toBe(false);
      expect(radio('Outside Dhaka').checked).toBe(false);
      expect(summary()).toContain('৳100');
    });

    it('asks for the area again after switching to another shipping method', async () => {
      await fillIn();
      await chooseArea(1, 11, UTTARA.id);
      await chooseZone('Outside Dhaka');
      expect(summary()).toContain('৳130');
      await confirm();
      expect(orders.place).not.toHaveBeenCalled();
    });

    it('keeps the chosen area when a pasted address is in the same zone', async () => {
      await fillIn();
      await chooseArea(1, 11, UTTARA.id);
      await paste('Sumaiya Akter, 01711223344, House 10, Uttara, Dhaka');
      await confirm();
      expect(orders.place.mock.lastCall![0].address).toEqual({
        area_id: UTTARA.id,
        address_line: 'House 10, Uttara, Dhaka',
        landmark: null,
      });
    });

    it('drops the chosen area when a pasted address is in the other zone', async () => {
      await fillIn();
      await chooseArea(1, 11, UTTARA.id);
      await paste('Sumaiya Akter, 01711223344, House 10, Zindabazar, Sylhet');
      expect(radio('Outside Dhaka').checked).toBe(true);
      await confirm();
      expect(orders.place).not.toHaveBeenCalled();
    });

    it('shows the charge outside Dhaka even when no area is listed there', async () => {
      locations.areas.mockImplementation((district) => of(district === 21 ? [] : AREAS[district]));
      await fillIn();
      await chooseZone('Outside Dhaka');
      expect(summary()).toContain('৳130');
      expect(summary()).not.toContain('৳70');
    });

    it('can still be used when the areas for the first charge cannot be loaded', async () => {
      locations.areas.mockImplementationOnce(() => throwError(() => new Error('offline')));
      await fillIn();
      await chooseArea(1, 11, UTTARA.id);
      await confirm();
      expect(orders.place).toHaveBeenCalledOnce();
    });
  });

  it('follows the shopper into another language, with what is already on the list', async () => {
    await open();
    await addProduct();
    TestBed.inject(I18nStore).set('bn');
    await fixture.whenStable();
    expect(wordsOf(root().querySelector('section li a'))).toBe('লেইস ব্রা');

    await confirm();
    expect(lastToast()).toBe('আপনার নাম, মোবাইল নম্বর, ঠিকানা ও ডেলিভারি এলাকা দিন।');
    const note = root().querySelector<HTMLInputElement>('input[maxlength="500"]')!;
    expect(note.placeholder).toBe('যেমন: ডেলিভারির আগে ফোন করবেন');
    expect(root().querySelector('[role=radiogroup]')!.getAttribute('aria-label')).toBe(
      'শিপিং পদ্ধতি বেছে নিন',
    );
  });

  describe('placing the order', () => {
    async function ready(): Promise<void> {
      await fillIn();
      await chooseArea(1, 11, UTTARA.id);
    }

    it('opens the confirmation of the new order and leaves the bag as it is', async () => {
      await ready();
      await confirm();
      expect(openPage.mock.lastCall![0]).toBe('/order/SC1/success');
      expect(bag.reset).not.toHaveBeenCalled();
    });

    it('asks for a product first', async () => {
      await open();
      await confirm();
      expect(orders.place).not.toHaveBeenCalled();
      expect(lastToast()).toBe('Please select at least one product.');
    });

    it('uses the coupon for the charge and for the order', async () => {
      await ready();
      const field = root().querySelector<HTMLInputElement>('aside input')!;
      field.value = ' eid10 ';
      field.dispatchEvent(new Event('input'));
      root().querySelector<HTMLButtonElement>('aside button')!.click();
      await fixture.whenStable();
      expect(orders.quote.mock.lastCall![3]).toBe('EID10');
      await confirm();
      expect(orders.place.mock.lastCall![0].coupon_code).toBe('EID10');
    });

    it('sends a code first when the order needs one, then places it with the proof', async () => {
      orders.quote.mockImplementation((id: number) => of(quoteFor(id, { requires_otp: true })));
      auth.requestOtp.mockReturnValue(of({ debug_code: null }));
      auth.verifyCheckout.mockReturnValue(of({ otp_token: 'proof' }));
      await ready();
      await confirm();
      expect(auth.requestOtp).toHaveBeenCalledWith('+8801712345678', 'checkout');
      expect(orders.place).not.toHaveBeenCalled();

      const code = root().querySelector<HTMLInputElement>('sc-otp-box input')!;
      code.value = '123456';
      code.dispatchEvent(new Event('input'));
      root().querySelector<HTMLButtonElement>('sc-otp-box button')!.click();
      await fixture.whenStable();
      expect(orders.place.mock.lastCall![0].otp_token).toBe('proof');
    });

    it('sends a code when only the server knew that one was needed', async () => {
      auth.requestOtp.mockReturnValue(of({ debug_code: null }));
      orders.place.mockReturnValue(
        throwError(() => new ApiFailure('OTP_REQUIRED', 'Code needed', 403)),
      );
      await ready();
      await confirm();
      expect(auth.requestOtp).toHaveBeenCalledOnce();
      expect(root().querySelector('sc-otp-box')).not.toBeNull();
    });

    it('uses one key for every try, also after the phone changed', async () => {
      orders.place.mockReturnValueOnce(throwError(() => new ApiFailure('NETWORK', 'No answer', 0)));
      await ready();
      await confirm();
      await paste('Name: Mitu\nPhone: 01812345678');
      await confirm();

      const [first, second] = orders.place.mock.calls.map(([, key]) => key as string);
      expect(orders.place).toHaveBeenCalledTimes(2);
      expect(orders.place.mock.lastCall![0].customer.phone).toBe('+8801812345678');
      expect(first).toBeTruthy();
      expect(second).toBe(first);
    });

    it('opens the order that an earlier try has already placed', async () => {
      const refused = new ApiFailure('ORDER_ALREADY_PLACED', 'Your order SC9 is placed.', 409, {
        order_code: 'SC9',
        status: 'pending',
        payment_method: 'cod',
        payment_status: 'unpaid',
      });
      orders.place.mockReturnValue(throwError(() => refused));
      await ready();
      await confirm();
      expect(openPage).toHaveBeenCalledWith('/order/SC9/success');
      expect(lastToast()).toBe('Your order SC9 is placed.');
    });
  });
});
