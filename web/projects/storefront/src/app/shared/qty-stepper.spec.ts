import { ComponentFixture, TestBed } from '@angular/core/testing';

import { I18nStore } from '../core/i18n.store';
import { MAX_QTY, QtyStepperComponent } from './qty-stepper';

describe('QtyStepperComponent', () => {
  function create(qty: number, max: number): ComponentFixture<QtyStepperComponent> {
    const fixture = TestBed.createComponent(QtyStepperComponent);
    fixture.componentRef.setInput('qty', qty);
    fixture.componentRef.setInput('max', max);
    fixture.detectChanges();
    return fixture;
  }

  const buttons = (fixture: ComponentFixture<QtyStepperComponent>): HTMLButtonElement[] => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
  ];

  it('asks for one more and one less', () => {
    const fixture = create(2, 5);
    const asked: number[] = [];
    fixture.componentInstance.qtyChange.subscribe((qty) => asked.push(qty));

    const [less, more] = buttons(fixture);
    less.click();
    more.click();

    expect(asked).toEqual([1, 3]);
  });

  it('stops at one and at what is in stock', () => {
    expect(buttons(create(1, 5)).map((button) => button.disabled)).toEqual([true, false]);
    expect(buttons(create(3, 3)).map((button) => button.disabled)).toEqual([false, true]);
  });

  it('never goes above what the shop accepts in one order line', () => {
    expect(buttons(create(MAX_QTY, 500)).map((button) => button.disabled)).toEqual([false, true]);
  });

  it('goes straight down to what is left when the stock has dropped', () => {
    const fixture = create(5, 3);
    const asked: number[] = [];
    fixture.componentInstance.qtyChange.subscribe((qty) => asked.push(qty));

    buttons(fixture)[0].click();

    expect(asked).toEqual([3]);
  });

  it('counts in the digits of the language', () => {
    TestBed.inject(I18nStore).set('bn');
    const count = (create(3, 5).nativeElement as HTMLElement).querySelector('[aria-live]');
    expect(count?.textContent).toBe('৩');
  });

  it('offers no smaller quantity when nothing is left', () => {
    expect(buttons(create(5, 0)).map((button) => button.disabled)).toEqual([true, true]);
  });
});
