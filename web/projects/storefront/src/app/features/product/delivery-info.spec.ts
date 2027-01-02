import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ShippingZone } from '../../core/api.types';
import { DeliveryStore } from '../../core/delivery.store';
import { I18nStore } from '../../core/i18n.store';
import { DeliveryInfoComponent } from './delivery-info';

const zone = (id: number, change: Partial<ShippingZone>): ShippingZone => ({
  id,
  code: 'inside_dhaka',
  name: 'Inside Dhaka',
  base_fee: '70.00',
  free_shipping_threshold: '3000.00',
  est_days_min: 1,
  est_days_max: 2,
  ...change,
});

describe('DeliveryInfoComponent', () => {
  const zones = signal<ShippingZone[]>([]);

  beforeEach(() => {
    zones.set([
      zone(1, {}),
      zone(2, {
        code: 'hill_tracts',
        name: 'Hill Tracts',
        base_fee: '150.00',
        free_shipping_threshold: null,
        est_days_min: 5,
        est_days_max: 5,
      }),
    ]);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DeliveryStore, useValue: { zones } }],
    });
  });

  function rows(isReturnable = true): { rows: string[]; text: string } {
    const fixture = TestBed.createComponent(DeliveryInfoComponent);
    fixture.componentRef.setInput('isReturnable', isReturnable);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const clean = (text: string | null): string => (text ?? '').replace(/\s+/g, ' ').trim();
    return {
      rows: [...element.querySelectorAll('li')].map((li) =>
        [...li.children].map((part) => clean(part.textContent)).join(' '),
      ),
      text: clean(element.textContent),
    };
  }

  it('lists the areas with the times and prices set in admin', () => {
    expect(rows().rows).toEqual([
      'Inside Dhaka 1–2 days ৳70 Free from ৳3,000',
      'Hill Tracts 5 days ৳150',
    ]);
  });

  it('knows the Bangla names of the usual areas', () => {
    const i18n = TestBed.inject(I18nStore);
    i18n.set('bn');
    expect(rows().rows).toEqual([
      'ঢাকার ভেতরে ১–২ দিন ৳৭০ ৳৩,০০০ থেকে ফ্রি',
      'Hill Tracts ৫ দিন ৳১৫০',
    ]);
    i18n.set('en');
  });

  it('makes no promise about delivery when the areas could not be loaded', () => {
    zones.set([]);
    const { rows: list, text } = rows();
    expect(list).toEqual([]);
    expect(text).toContain('Checkout shows');
    expect(text).not.toContain('৳');
  });

  it('says that panties cannot come back, and nothing else about exchanges', () => {
    expect(rows(true).text).toContain('within 3 days');
    const text = rows(false).text;
    expect(text).toContain("can't be returned");
    expect(text).not.toContain('within 3 days');
  });
});
