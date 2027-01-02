import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ReturnRequestSummary } from '../../core/api.types';
import { I18nStore, Locale } from '../../core/i18n.store';
import { ReturnsService } from '../../core/services';
import { wordsOf } from '../../testing/words-of';
import { ReturnsPage } from './returns.page';

const REQUEST: ReturnRequestSummary = {
  code: 'SCR100001',
  order_code: 'SC100123',
  type: 'exchange',
  reason: 'wrong_size',
  status: 'requested',
  description: null,
  resolution_note: null,
  items: [
    { product_name: 'Lace Bra', variant_label: '34B / Rose', qty: 2 },
    { product_name: 'Satin Robe', variant_label: 'M', qty: 1 },
    { product_name: 'Gift Box', variant_label: '', qty: 1 },
  ],
  created_at: '2026-01-05T04:30:00Z',
};

describe('ReturnsPage', () => {
  async function show(request: ReturnRequestSummary, locale: Locale = 'en'): Promise<HTMLElement> {
    const mine = vi.fn(() => of({ items: [request], meta: { page: 1, limit: 10, total: 1 } }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ReturnsService, useValue: { mine } }],
    });
    TestBed.inject(I18nStore).set(locale);
    const fixture = TestBed.createComponent(ReturnsPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('names the items of a past request with their size and quantity', async () => {
    const root = await show(REQUEST);
    expect([...root.querySelectorAll('li li')].map(wordsOf)).toEqual([
      'Lace Bra (34B / Rose) × 2',
      'Satin Robe (M) × 1',
      'Gift Box × 1',
    ]);
  });

  it('says what a request was about and what became of it', async () => {
    const root = await show({ ...REQUEST, items: [] });
    expect(wordsOf(root.querySelector('li'))).toBe(
      'Exchange SCR100001 · Order SC100123 Requested Requested 5 Jan 2026 · Wrong size',
    );
  });

  it('says all of it in Bangla', async () => {
    const bra = {
      product_name: 'Lace Bra',
      product_name_bn: 'লেইস ব্রা',
      variant_label: '34B / Rose',
      variant_label_bn: '34B / গোলাপি',
      qty: 2,
    };
    const root = await show({ ...REQUEST, items: [bra], resolution_note: 'OK' }, 'bn');
    expect(wordsOf(root.querySelector('li'))).toBe(
      'এক্সচেঞ্জ SCR100001 · অর্ডার SC100123 অনুরোধ করা হয়েছে ' +
        'অনুরোধের তারিখ: ৫ জানুয়ারি ২০২৬ · সাইজ ঠিক হয়নি ' +
        'লেইস ব্রা (34B / গোলাপি) × ২ আমাদের উত্তর: OK',
    );
  });
});
