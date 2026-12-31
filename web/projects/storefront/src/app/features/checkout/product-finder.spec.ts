import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { CatalogService } from '../../core/services';
import { ImageSearchStore } from '../../shared/image-search/image-search.store';
import { FoundProduct, ProductFinderComponent } from './product-finder';

const hit = { slug: 'bra', name: 'Lace Bra', image_url: null, price: '650.00' };
const product = {
  slug: 'bra',
  name_en: 'Lace Bra',
  name_bn: null,
  images: [],
  price_min: '650.00',
  attributes: [],
  variants: [{ id: 5, label: '', price: '650.00', available: 3, in_stock: true, value_ids: [] }],
};

describe('ProductFinderComponent', () => {
  it('finds a product by a typed name and adds the only variant at once', async () => {
    vi.useFakeTimers();
    const suggest = vi.fn(() => of({ products: [hit], categories: [] }));
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogService, useValue: { suggest, product: () => of(product) } },
        { provide: ImageSearchStore, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(ProductFinderComponent);
    const found: FoundProduct[] = [];
    fixture.componentInstance.found.subscribe((item) => found.push(item));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector<HTMLInputElement>('input[type=search]')!;
    field.value = 'lace';
    field.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('li button')!.click();
    await vi.advanceTimersByTimeAsync(0);
    vi.useRealTimers();
    expect(suggest).toHaveBeenCalledWith('lace');
    expect(found.map((item) => item.variantId)).toEqual([5]);
  });
});
