import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { COMPARE_KEY, CompareStore } from '../../core/compare.store';
import { CatalogService } from '../../core/services';
import { ComparePage } from './compare.page';

const product = (id: number) => ({
  id,
  slug: `bra-${id}`,
  name_en: `Bra ${id}`,
  name_bn: null,
  images: [],
  variants: [],
  attributes: [],
  brand: null,
  price_min: '500.00',
  price_max: '500.00',
  avg_rating: '0',
  review_count: 0,
  in_stock: true,
});

describe('ComparePage', () => {
  let onSale: readonly number[];
  let detail: (slug: string) => Observable<unknown>;
  let fixture: ComponentFixture<ComparePage>;
  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const products = vi.fn(({ ids }: { ids: readonly number[] }) =>
    of({ items: ids.filter((id) => onSale.includes(id)).map(product) }),
  );

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(COMPARE_KEY, '[7,8]');
    detail = (slug) => of(product(Number(slug.split('-')[1])));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogService, useValue: { products, product: (s: string) => detail(s) } },
      ],
    });
  });

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(ComparePage);
    await fixture.whenStable();
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
  }

  it('shows the products side by side', async () => {
    onSale = [7, 8];
    await open();
    expect([...page().querySelectorAll('thead th a')].map((a) => a.textContent?.trim())).toEqual([
      'Bra 7',
      'Bra 8',
    ]);
  });

  it('shows the empty list when the shop no longer has any of them', async () => {
    onSale = [];
    await open();
    expect(page().querySelector('sc-error')).toBeNull();
    expect(page().querySelector('sc-empty')).not.toBeNull();
    expect(TestBed.inject(CompareStore).count()).toBe(0);
  });

  it('forgets the ones that are gone, so they do not take up a place', async () => {
    onSale = [8];
    await open();
    expect(page().querySelectorAll('thead th')).toHaveLength(1);
    expect(TestBed.inject(CompareStore).ids()).toEqual([8]);
  });

  it('keeps a product that only failed to load', async () => {
    onSale = [7, 8];
    const works = detail;
    detail = (slug) => (slug === 'bra-7' ? throwError(() => new Error('down')) : works(slug));
    await open();
    expect(page().querySelectorAll('thead th')).toHaveLength(1);
    expect(TestBed.inject(CompareStore).ids()).toEqual([7, 8]);
  });
});
