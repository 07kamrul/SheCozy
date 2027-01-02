import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { PaymentMethod } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { OrderService } from '../../core/services';
import { PaymentOptionsComponent } from './payment-options';

describe('PaymentOptionsComponent', () => {
  const paymentMethods = vi.fn((): Observable<PaymentMethod[]> => of([]));
  let fixture: ComponentFixture<PaymentOptionsComponent>;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [{ provide: OrderService, useValue: { paymentMethods } }],
    });
  });

  async function open(): Promise<HTMLInputElement[]> {
    fixture = TestBed.createComponent(PaymentOptionsComponent);
    fixture.componentRef.setInput('method', 'cod');
    await fixture.whenStable();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll('input')];
  }

  it('names the ways to pay in the shopper’s language', async () => {
    TestBed.inject(I18nStore).set('bn');
    paymentMethods.mockReturnValue(of(['cod', 'bkash']));
    await open();

    const names = (fixture.nativeElement as HTMLElement).querySelectorAll('b');
    expect([...names].map((name) => name.textContent)).toEqual(['ক্যাশ অন ডেলিভারি', 'বিকাশ']);
  });

  it('changes the way to pay', async () => {
    paymentMethods.mockReturnValue(of(['cod', 'bkash', 'sslcommerz']));
    const radios = await open();
    expect(radios.map((radio) => radio.checked)).toEqual([true, false, false]);
    radios[1].click();
    expect(fixture.componentInstance.method()).toBe('bkash');
  });

  it('offers only what the shop can take now', async () => {
    paymentMethods.mockReturnValue(of(['cod', 'sslcommerz']));
    expect((await open()).map((radio) => radio.value)).toEqual(['cod', 'sslcommerz']);
  });

  it('offers cash on delivery when the list cannot be loaded, and asks again next time', async () => {
    paymentMethods.mockReturnValueOnce(throwError(() => new Error('offline')));
    expect((await open()).map((radio) => radio.value)).toEqual(['cod']);

    paymentMethods.mockReturnValue(of(['cod', 'bkash']));
    expect((await open()).map((radio) => radio.value)).toEqual(['cod', 'bkash']);
    expect(paymentMethods).toHaveBeenCalledTimes(2);
  });
});
