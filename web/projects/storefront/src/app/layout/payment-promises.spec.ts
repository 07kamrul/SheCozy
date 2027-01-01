import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';

import { Api } from '../core/api';
import { PaymentMethod } from '../core/api.types';
import { I18nStore } from '../core/i18n.store';
import { OrderService } from '../core/services';
import { FooterComponent } from './footer';
import { TopBannerComponent } from './top-banner';

/** What a part of every page says about paying, while the checkout takes these. */
async function textOf(
  part: Type<unknown>,
  methods: PaymentMethod[],
  language: 'en' | 'bn' = 'en',
): Promise<string> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: Api, useValue: { get: () => NEVER } },
      { provide: OrderService, useValue: { paymentMethods: () => of(methods) } },
    ],
  });
  TestBed.inject(I18nStore).set(language);
  const fixture = TestBed.createComponent(part);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).textContent.replace(/\s+/g, ' ');
}

describe('promises about paying', () => {
  it.each([TopBannerComponent, FooterComponent])('name bKash while it works: %o', async (part) => {
    const text = await textOf(part, ['cod', 'bkash']);
    expect(text).toContain('Cash on delivery');
    expect(text).toContain('bKash');
  });

  it.each([TopBannerComponent, FooterComponent])(
    'name only cash on delivery when nothing else works: %o',
    async (part) => {
      const text = await textOf(part, ['cod']);
      expect(text).toContain('Cash on delivery');
      expect(text).not.toMatch(/bKash|card/i);
    },
  );

  it('name no cash on delivery, Nagad or Rocket while the shop does not take them', async () => {
    const banner = await textOf(TopBannerComponent, ['bkash']);
    TestBed.resetTestingModule();
    const footer = await textOf(FooterComponent, ['bkash']);
    expect(`${banner} ${footer}`).not.toMatch(/cash on delivery|nagad|rocket/i);
  });

  it('leave out the search by photo while it is switched off', async () => {
    expect(await textOf(TopBannerComponent, ['cod'])).not.toContain('Search by Image');
  });

  it('are in Bangla for a Bangla shopper', async () => {
    const text = await textOf(TopBannerComponent, ['cod', 'bkash'], 'bn');
    expect(text).toContain('ক্যাশ অন ডেলিভারি');
    expect(text).toContain('বিকাশ');
  });
});
