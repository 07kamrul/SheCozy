import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, Subject, of } from 'rxjs';

import { Address } from '../../core/api.types';
import { AccountService, LocationService } from '../../core/services';
import { Toasts } from '../../core/toasts';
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
  const locations = { divisions: () => of([]), districts: () => of([]), areas: () => of([]) };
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

  describe('keyboard focus', () => {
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
