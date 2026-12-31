import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminAuth } from '../../core/admin-auth';
import { AfterSalesApi } from '../../core/admin.services';
import { ReturnRequest } from '../../core/admin.types';
import { RETURN_NEXT, ReturnsPage } from './returns.page';

const received = (code: string): ReturnRequest =>
  ({
    code,
    order_code: 'SC100001',
    status: 'received',
    type: 'return',
    reason: 'wrong_size',
    items: [],
    created_at: '2026-01-05T00:00:00Z',
  }) as unknown as ReturnRequest;

describe('ReturnsPage', () => {
  const api = { returns: vi.fn(), decide: vi.fn() };
  let fixture: ComponentFixture<ReturnsPage>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const buttons = (name: string): HTMLButtonElement[] =>
    [...root().querySelectorAll('button')].filter((b) => b.textContent?.trim() === name);
  const refundMethod = (): HTMLSelectElement => root().querySelectorAll('select')[1];

  beforeEach(async () => {
    vi.clearAllMocks();
    api.returns.mockReturnValue(
      of({ items: [received('RT1'), received('RT2')], meta: { page: 1, limit: 20, total: 2 } }),
    );
    api.decide.mockReturnValue(of(received('RT1')));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AfterSalesApi, useValue: api },
        { provide: AdminAuth, useValue: { can: () => true } },
      ],
    });
    fixture = TestBed.createComponent(ReturnsPage);
    await fixture.whenStable();
  });

  async function openReturn(index: number): Promise<void> {
    buttons('Decide')[index].click();
    await fixture.whenStable();
  }

  it('offers for a received return what the server accepts', () => {
    expect(RETURN_NEXT['received']).toEqual(['refunded', 'rejected']);
  });

  it('sends the refund method that it shows', async () => {
    await openReturn(0);
    refundMethod().value = 'cash';
    refundMethod().dispatchEvent(new Event('change'));
    await fixture.whenStable();
    buttons('Cancel')[0].click();
    await fixture.whenStable();

    await openReturn(1);
    const shown = refundMethod().value;
    buttons('Confirm')[0].click();
    await fixture.whenStable();
    expect(shown).toBe('bkash');
    expect(api.decide).toHaveBeenCalledWith('RT2', 'refunded', null, shown);
  });
});
