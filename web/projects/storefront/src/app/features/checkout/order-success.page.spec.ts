import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Analytics } from '../../core/analytics.service';
import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { OrderService } from '../../core/services';
import { OrderSuccessPage } from './order-success.page';

describe('OrderSuccessPage', () => {
  it('names the order and leaves the bag alone, which a 1-click order did not touch', async () => {
    const bag = { reset: vi.fn(), load: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { isLoggedIn: () => false } },
        { provide: OrderService, useValue: {} },
        { provide: Analytics, useValue: { trackPurchaseOnce: vi.fn() } },
        { provide: CartStore, useValue: bag },
      ],
    });
    const fixture = TestBed.createComponent(OrderSuccessPage);
    fixture.componentRef.setInput('code', 'SC100004');
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('SC100004');
    expect(bag.reset).not.toHaveBeenCalled();
  });
});
