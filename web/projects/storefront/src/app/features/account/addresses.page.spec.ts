import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, Subject, of } from 'rxjs';

import { Address } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { AccountService, LocationService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { wordsOf } from '../../testing/words-of';
import { AddressesPage } from './addresses.page';

const OFFICE: Address = {
  id: 2,
  label: 'Office',
  recipient_name: 'Test Shopper',
  phone: '+8801712345678',
  area_id: 9,
  address_line: 'House 4, Road 7',
  landmark: null,
  is_default: false,
};

describe('AddressesPage', () => {
  const account = {
    addresses: vi.fn(() => of([OFFICE])),
    updateAddress: vi.fn((): Observable<Address> => of(OFFICE)),
  };
  const place = (id: number) => [{ id, name_en: `Place ${id}`, name_bn: '' }];
  const locations = {
    divisions: () => of(place(1)),
    districts: () => of(place(4)),
    areas: () => of(place(9)),
  };
  let fixture: ComponentFixture<AddressesPage>;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: AccountService, useValue: account },
        { provide: LocationService, useValue: locations },
      ],
    });
    fixture = TestBed.createComponent(AddressesPage);
    await fixture.whenStable();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  async function press(name: string): Promise<void> {
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.click();
    await fixture.whenStable();
  }

  async function save(): Promise<void> {
    root()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  }
  const focused = (): string | undefined => document.activeElement?.textContent?.trim();

  it('shows an address in Bangla and still saves the word that the API knows for its kind', async () => {
    TestBed.inject(I18nStore).set('bn');
    await fixture.whenStable();
    expect(wordsOf(root().querySelector('ul > li'))).toBe(
      'অফিস Test Shopper House 4, Road 7 ফোন: +8801712345678 ডিফল্ট করুন এডিট করুন মুছে ফেলুন',
    );

    await press('এডিট করুন');
    await press('বাসা');
    await save();
    expect(account.updateAddress).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ label: 'Home' }),
    );
  });

  it('tells a shopper in Bangla what is missing', async () => {
    TestBed.inject(I18nStore).set('bn');
    await fixture.whenStable();
    await press('+ নতুন ঠিকানা যোগ করুন');
    await save();
    expect([...root().querySelectorAll('.field-error')].map((e) => e.textContent!.trim())).toEqual([
      'আপনার পুরো নাম লিখুন।',
      'সঠিক মোবাইল নম্বর দিন, যেমন 01712345678।',
      'বিভাগ, জেলা ও এলাকা বেছে নিন।',
      'বাসা, রোড ও এলাকার বিবরণ লিখুন।',
    ]);
  });

  it('makes an address the default without changing the rest', async () => {
    await press('Set as default');
    const { id, ...rest } = OFFICE;
    expect(account.updateAddress).toHaveBeenCalledWith(id, { ...rest, is_default: true });
  });

  it('closes the form of an address that became the default', async () => {
    await press('Edit');
    await press('Set as default');
    expect(root().querySelector('form')).toBeNull();
  });

  it('does not undo a new default by saving a form that was already open', async () => {
    const home: Address = { ...OFFICE, id: 1, label: 'Home', is_default: true };
    account.addresses.mockReturnValueOnce(of([home, OFFICE]));
    fixture = TestBed.createComponent(AddressesPage);
    await fixture.whenStable();

    await press('Edit'); // the first address, Home
    await press('Set as default'); // the only other one, Office
    await save();

    expect(account.updateAddress).toHaveBeenLastCalledWith(
      home.id,
      expect.objectContaining({ is_default: false }),
    );
  });

  it('keeps the area of an address that is edited', async () => {
    await press('Edit');
    expect(root().querySelector('sc-area-picker')).toBeNull();
    await save();
    expect(account.updateAddress).toHaveBeenCalledWith(2, expect.objectContaining({ area_id: 9 }));
  });

  async function choose(list: number, id: number): Promise<void> {
    const select = root().querySelectorAll('select')[list];
    select.value = String(id);
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  it('keeps the choice of area open when the shopper picks the same area again', async () => {
    await press('Edit');
    await press('Change area');
    await choose(0, 1);
    await choose(1, 4);
    await choose(2, 9);
    expect(root().querySelector('sc-area-picker')).not.toBeNull();

    await save();
    expect(account.updateAddress).toHaveBeenCalledWith(2, expect.objectContaining({ area_id: 9 }));
  });

  it('starts with the saved area again when the next address is edited', async () => {
    await press('Edit');
    await press('Change area');
    await press('Cancel');
    await press('Edit');
    expect(root().querySelector('sc-area-picker')).toBeNull();
  });

  it('lets no other form open while an address is being saved, as saving would close it', async () => {
    const answer = new Subject<Address>();
    account.updateAddress.mockReturnValueOnce(answer);
    await press('Edit');
    await save();
    const isDisabled = (name: string): boolean =>
      [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.disabled;
    expect([isDisabled('Edit'), isDisabled('Cancel')]).toEqual([true, true]);

    answer.next(OFFICE);
    answer.complete();
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
    expect(isDisabled('Edit')).toBe(false);
  });

  describe('keyboard focus', () => {
    it('goes to the first choice when the area is changed', async () => {
      await press('Edit');
      await press('Change area');
      expect(document.activeElement).toBe(root().querySelector('sc-area-picker select'));
    });

    it('is on the page itself until something is opened', () => {
      expect(document.activeElement).toBe(document.body);
    });

    it('goes to the form of an address that is edited, which is scrolled into view', async () => {
      await press('Edit');
      expect(focused()).toBe('Edit address');
      expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    });

    it('goes to the form of a new address', async () => {
      await press('+ Add new address');
      expect(focused()).toBe('Add a delivery address');
    });

    it('goes back to the button for a new address once the form is closed', async () => {
      await press('Edit');
      await press('Cancel');
      expect(focused()).toBe('+ Add new address');
    });

    it('goes there after saving, too', async () => {
      await press('Edit');
      await save();
      expect(focused()).toBe('+ Add new address');
    });

    it('is left alone when the shopper is on another page by the time it is saved', async () => {
      const answer = new Subject<Address>();
      account.updateAddress.mockReturnValueOnce(answer);
      await press('Edit');
      await save();
      fixture.destroy();

      answer.next(OFFICE);
      await new Promise((done) => setTimeout(done));
      const messages = TestBed.inject(Toasts).items();
      expect(messages.map(({ text }) => text)).toEqual(['Address saved']);
    });
  });
});
