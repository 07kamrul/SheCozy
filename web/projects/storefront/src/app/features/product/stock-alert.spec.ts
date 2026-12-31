import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { CatalogService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { StockAlertComponent } from './stock-alert';

describe('StockAlertComponent', () => {
  const stockAlert = vi.fn(() => of(null));
  const toasts = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogService, useValue: { stockAlert } },
        { provide: Toasts, useValue: toasts },
      ],
    });
  });

  async function send(phone: string): Promise<ComponentFixture<StockAlertComponent>> {
    const fixture = TestBed.createComponent(StockAlertComponent);
    fixture.componentRef.setInput('slug', 'lace-bra');
    fixture.componentRef.setInput('variantId', 5);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const field = element.querySelector('input')!;
    field.value = phone;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('asks for a message when the option is back', async () => {
    const fixture = await send(' 01712345678 ');
    expect(stockAlert).toHaveBeenCalledWith('lace-bra', 5, '+8801712345678');
    expect(toasts.success).toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).querySelector('input')!.value).toBe('');
  });

  it.each(['01712 345678', '01712-345678', '+880 1712 345678'])(
    'accepts %s, as the checkout does',
    async (phone) => {
      await send(phone);
      expect(stockAlert).toHaveBeenCalledWith('lace-bra', 5, '+8801712345678');
    },
  );

  it('says beside the field when the number is wrong', async () => {
    const fixture = await send('12345');
    expect(stockAlert).not.toHaveBeenCalled();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role=alert]')?.textContent).toContain('01XXXXXXXXX');
    expect(element.querySelector('input')!.getAttribute('aria-invalid')).toBe('true');
  });
});
