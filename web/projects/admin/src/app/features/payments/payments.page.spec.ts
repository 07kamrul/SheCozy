import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { PaymentsAdminApi } from '../../core/admin.services';
import { PaymentsPage } from './payments.page';

describe('PaymentsPage', () => {
  it('filters by the states that the server gives to payments', async () => {
    const api = {
      list: vi.fn(() => of({ items: [], meta: { page: 1, limit: 20, total: 0 } })),
    };
    TestBed.configureTestingModule({ providers: [{ provide: PaymentsAdminApi, useValue: api }] });
    const fixture = TestBed.createComponent(PaymentsPage);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const filter = root.querySelector<HTMLSelectElement>('select[aria-label="Payment status"]')!;

    expect([...filter.options].map((option) => option.value)).toEqual([
      '',
      'initiated',
      'succeeded',
      'failed',
      'cancelled',
    ]);

    filter.value = 'succeeded';
    filter.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'succeeded' }));
  });
});
