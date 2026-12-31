import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminAuth } from '../../core/admin-auth';
import { AfterSalesApi } from '../../core/admin.services';
import { ReturnRequest } from '../../core/admin.types';
import { ReturnsPage, nextDecisions } from './returns.page';

const received = (code: string, values: Partial<ReturnRequest> = {}): ReturnRequest => ({
  code,
  order_code: 'SC100001',
  status: 'received',
  type: 'return',
  reason: 'wrong_size',
  description: null,
  resolution_note: null,
  refund_amount: '616.67',
  items: [],
  created_at: '2026-01-05T00:00:00Z',
  ...values,
});

describe('nextDecisions', () => {
  it('offers for each status what the server accepts', () => {
    const next = (status: string) => nextDecisions({ status, type: 'return' }, true);

    expect(next('requested')).toEqual(['approved', 'rejected']);
    expect(next('approved')).toEqual(['received', 'rejected']);
    expect(next('received')).toEqual(['refunded', 'rejected']);
    expect(next('refunded')).toEqual(['completed']);
    expect(next('rejected')).toEqual([]);
  });

  it('completes an exchange without a refund first of all', () => {
    const next = nextDecisions({ status: 'received', type: 'exchange' }, true);

    expect(next).toEqual(['completed', 'refunded', 'rejected']);
  });

  it('offers a refund only to staff who may pay one', () => {
    const next = (type: string) => nextDecisions({ status: 'received', type }, false);

    expect(next('return')).toEqual(['rejected']);
    expect(next('exchange')).toEqual(['completed', 'rejected']);
  });
});

describe('ReturnsPage', () => {
  const api = { returns: vi.fn(), decide: vi.fn() };
  const can = vi.fn();
  let fixture: ComponentFixture<ReturnsPage>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const buttons = (name: string): HTMLButtonElement[] =>
    [...root().querySelectorAll('button')].filter((b) => b.textContent?.trim() === name);
  const refundMethod = (): HTMLSelectElement => root().querySelectorAll('select')[1];

  async function show(...items: ReturnRequest[]): Promise<void> {
    api.returns.mockReturnValue(of({ items, meta: { page: 1, limit: 20, total: items.length } }));
    fixture = TestBed.createComponent(ReturnsPage);
    await fixture.whenStable();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    can.mockReturnValue(true);
    api.decide.mockReturnValue(of(received('RT1')));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AfterSalesApi, useValue: api },
        { provide: AdminAuth, useValue: { can } },
      ],
    });
  });

  async function openReturn(index: number): Promise<void> {
    buttons('Decide')[index].click();
    await fixture.whenStable();
  }

  it('sends the refund method that it shows', async () => {
    await show(received('RT1'), received('RT2'));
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

  it('says how much the customer gets before staff confirm a refund', async () => {
    await show(received('RT1'));
    await openReturn(0);
    const dialog = (): string => root().querySelector('[role="dialog"]')?.textContent ?? '';
    const whenRefunded = dialog();

    const decision = root().querySelectorAll('select')[0];
    decision.value = 'rejected';
    decision.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(whenRefunded).toContain('৳616.67');
    expect(dialog()).not.toContain('৳616.67');
  });

  it('shows in the list what was paid back, but not what is only expected', async () => {
    await show(received('RT1'), received('RT2', { status: 'refunded', refund_amount: '455.00' }));

    const [open, refunded] = [...root().querySelectorAll('tbody tr')].map((r) => r.textContent);

    expect(open).not.toContain('৳');
    expect(refunded).toContain('৳455');
  });

  it('has nothing to decide on a refund for staff who may only write', async () => {
    can.mockImplementation((permission: string) => permission === 'returns.write');
    await show(received('RT1'));
    await openReturn(0);

    const options = [...root().querySelectorAll('[role="dialog"] option')];

    expect(options.map((option) => option.textContent?.trim())).toEqual(['rejected']);
  });

  it('tells staff that the customer reads the note', async () => {
    await show(received('RT1'));
    root().querySelector<HTMLButtonElement>('td button, li button, article button')?.click();
    await fixture.whenStable();

    const note = root().querySelector('textarea')!.closest('label')!;
    expect(note.textContent).toContain('Note for the customer');
  });
});
