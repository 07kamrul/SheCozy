import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ReturnRequestSummary } from '../../core/api.types';
import { ReturnsService } from '../../core/services';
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
  it('names the items of a past request with their size and quantity', async () => {
    const mine = vi.fn(() => of({ items: [REQUEST], meta: { page: 1, limit: 10, total: 1 } }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ReturnsService, useValue: { mine } }],
    });
    const fixture = TestBed.createComponent(ReturnsPage);
    await fixture.whenStable();

    const items = (fixture.nativeElement as HTMLElement).querySelectorAll('li li');
    expect([...items].map((li) => li.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'Lace Bra (34B / Rose) × 2',
      'Satin Robe (M) × 1',
      'Gift Box × 1',
    ]);
  });
});
