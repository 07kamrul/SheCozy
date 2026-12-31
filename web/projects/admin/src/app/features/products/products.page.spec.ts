import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminAuth } from '../../core/admin-auth';
import { CatalogAdminApi } from '../../core/admin.services';
import { AdminProductRow } from '../../core/admin.types';
import { ProductsPage } from './products.page';

const row = (id: number): AdminProductRow =>
  ({ id, name_en: `Bra ${id}`, slug: `bra-${id}`, status: 'draft' }) as unknown as AdminProductRow;

describe('ProductsPage', () => {
  const api = { products: vi.fn(), bulkStatus: vi.fn() };
  let fixture: ComponentFixture<ProductsPage>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    api.products.mockImplementation(() =>
      of({ items: [row(1), row(2)], meta: { page: 1, limit: 20, total: 60 } }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogAdminApi, useValue: api },
        { provide: AdminAuth, useValue: { can: () => true } },
      ],
    });
    fixture = TestBed.createComponent(ProductsPage);
    await fixture.whenStable();
    const box = root().querySelector<HTMLInputElement>('thead input[type=checkbox]')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  });

  it('forgets the ticked products when the header search shows others', async () => {
    expect(root().textContent).toContain('2 selected');
    fixture.componentRef.setInput('q', 'panty');
    await fixture.whenStable();
    expect(root().textContent).not.toContain('selected');
  });

  it('forgets the ticked products on another page', async () => {
    const next = [...root().querySelectorAll<HTMLButtonElement>('sc-pagination button')].find(
      (b) => b.textContent?.trim() === '2',
    )!;
    next.click();
    await fixture.whenStable();
    expect(root().textContent).not.toContain('selected');
  });
});
