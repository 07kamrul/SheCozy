import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AdminAuth } from '../../core/admin-auth';
import { InventoryApi } from '../../core/admin.services';
import { InventoryPage } from './inventory.page';

describe('InventoryPage', () => {
  async function render(canWrite = true): Promise<HTMLElement> {
    const list = () =>
      of({
        items: [
          {
            variant_id: 1,
            product_id: 1,
            product_name: 'Bra',
            sku: 'B-1',
            reserved: 0,
            is_low: false,
          },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: InventoryApi, useValue: { list } },
        { provide: AdminAuth, useValue: { can: () => canWrite } },
      ],
    });
    const fixture = TestBed.createComponent(InventoryPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('labels the cells so that each stock row reads as a card on a phone', async () => {
    const root = await render();

    expect(root.querySelector('table')!.classList).toContain('table-cards');
    const cells = [...root.querySelector('tbody tr')!.querySelectorAll('td')];
    expect(cells.map((td) => td.getAttribute('data-label'))).toEqual([
      null,
      'SKU',
      'On hand',
      'Reserved',
      'Available',
      'Reorder at / qty',
      'Bin',
      'Actions',
    ]);
    // A label on a phone is the heading of that column on a desktop.
    const headings = [...root.querySelectorAll('thead th')].map((th) => th.textContent!.trim());
    expect(cells.map((td, i) => td.getAttribute('data-label') ?? headings[i])).toEqual(headings);
  });

  it('offers no Adjust to staff who may only read', async () => {
    const names = async (canWrite: boolean): Promise<string[]> =>
      [...(await render(canWrite)).querySelectorAll('tbody button')].map((button) =>
        button.textContent!.trim(),
      );
    expect(await names(true)).toContain('Adjust');
    TestBed.resetTestingModule();
    expect(await names(false)).not.toContain('Adjust');
  });
});
