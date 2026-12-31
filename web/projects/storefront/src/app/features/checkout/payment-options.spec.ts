import { TestBed } from '@angular/core/testing';

import { PaymentOptionsComponent } from './payment-options';

describe('PaymentOptionsComponent', () => {
  it('changes the way to pay', async () => {
    const fixture = TestBed.createComponent(PaymentOptionsComponent);
    fixture.componentRef.setInput('method', 'cod');
    await fixture.whenStable();
    const radios = (fixture.nativeElement as HTMLElement).querySelectorAll('input');
    expect([...radios].map((radio) => radio.checked)).toEqual([true, false, false]);
    radios[1].click();
    expect(fixture.componentInstance.method()).toBe('bkash');
  });
});
