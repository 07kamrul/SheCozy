import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { Cart } from '../core/api.types';
import { DeliveryStore } from '../core/delivery.store';
import { FreeDeliveryNoteComponent, missingForFreeDelivery } from './free-delivery-note';

const cart = (subtotal: string, discount = '0', free_shipping = false): Cart =>
  ({ subtotal, discount, free_shipping }) as Cart;

const textFor = (value: Cart, freeFrom: number | null): string => {
  TestBed.configureTestingModule({
    providers: [{ provide: DeliveryStore, useValue: { freeFrom: signal(freeFrom) } }],
  });
  const fixture = TestBed.createComponent(FreeDeliveryNoteComponent);
  fixture.componentRef.setInput('cart', value);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent?.trim() ?? '';
};

describe('missingForFreeDelivery', () => {
  it('counts what the shopper pays after the discount', () => {
    expect(missingForFreeDelivery(cart('2600.00', '100.00'), 3000)).toBe(500);
    expect(missingForFreeDelivery(cart('3100.00'), 3000)).toBe(0);
  });

  it('is nothing with a free-delivery coupon', () => {
    expect(missingForFreeDelivery(cart('100.00', '0', true), null)).toBe(0);
  });
});

describe('sc-free-delivery-note', () => {
  it('says what is missing by the limit from the shipping zones', () => {
    expect(textFor(cart('1500.00'), 2000)).toContain('Add ৳500 more for free delivery');
  });

  it('says so once delivery is free', () => {
    expect(textFor(cart('2000.00'), 2000)).toContain('Delivery is free');
  });

  it('promises nothing when an area has no free delivery', () => {
    expect(textFor(cart('9000.00'), null)).toBe('');
  });
});
