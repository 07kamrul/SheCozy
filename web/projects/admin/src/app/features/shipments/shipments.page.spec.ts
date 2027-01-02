import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AdminAuth } from '../../core/admin-auth';
import { ShippingApi } from '../../core/admin.services';
import { ShipmentsPage } from './shipments.page';

describe('ShipmentsPage', () => {
  async function render(canWrite = true): Promise<HTMLElement> {
    const list = () =>
      of({
        items: [
          {
            id: 1,
            order_code: 'SC100001',
            courier: 'steadfast',
            status: 'pending',
            cod_amount: '650.00',
          },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ShippingApi, useValue: { list } },
        { provide: AdminAuth, useValue: { can: () => canWrite } },
      ],
    });
    const fixture = TestBed.createComponent(ShipmentsPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('labels the cells so that each shipment reads as a card on a phone', async () => {
    const root = await render();

    expect(root.querySelector('table')!.classList).toContain('table-cards');
    const cells = [...root.querySelector('tbody tr')!.querySelectorAll('td')];
    expect(cells.map((td) => td.getAttribute('data-label'))).toEqual([
      null,
      'Courier',
      'Consignment',
      'COD',
      'Booked',
      'Remitted',
      'Status',
      'Action',
    ]);
    // A label on a phone is the heading of that column on a desktop.
    const headings = [...root.querySelectorAll('thead th')].map((th) => th.textContent!.trim());
    expect(cells.map((td, i) => td.getAttribute('data-label') ?? headings[i])).toEqual(headings);
  });

  it('offers no Cancel to staff who may only read', async () => {
    const names = async (canWrite: boolean): Promise<string[]> =>
      [...(await render(canWrite)).querySelectorAll('tbody button')].map((button) =>
        button.textContent!.trim(),
      );
    expect(await names(true)).toContain('Cancel');
    TestBed.resetTestingModule();
    expect(await names(false)).not.toContain('Cancel');
  });
});
