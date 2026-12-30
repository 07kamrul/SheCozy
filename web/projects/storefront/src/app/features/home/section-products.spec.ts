import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';

import { HomeSection, Paged, ProductCard } from '../../core/api.types';
import { CatalogService } from '../../core/services';
import { SectionProducts } from './section-products';

const SECTION: HomeSection = {
  id: 4,
  type: 'product_carousel',
  title_en: 'New',
  title_bn: null,
  config: { sort: 'newest', limit: 12 },
};
const PAGE: Paged<ProductCard[]> = { items: [], meta: { page: 1, limit: 12, total: 0 } };

describe('SectionProducts', () => {
  const products = vi.fn();

  function create(): SectionProducts {
    TestBed.configureTestingModule({
      providers: [SectionProducts, { provide: CatalogService, useValue: { products } }],
    });
    return TestBed.inject(SectionProducts);
  }

  beforeEach(() => products.mockReset());

  it('hands a section that starts up later the page it already has, without asking again', () => {
    products.mockReturnValue(of(PAGE));
    const store = create();
    store.keep([SECTION]);

    let received: unknown = 'nothing yet';
    store.first(SECTION).subscribe((page) => (received = page)); // answers at once, not later

    expect(received).toBe(PAGE);
    expect(products).toHaveBeenCalledTimes(1);
  });

  it('does not ask for sections without products', () => {
    create().keep([{ ...SECTION, type: 'category_tiles' }]);
    expect(products).not.toHaveBeenCalled();
  });

  it('gives an empty page when the products cannot be loaded, so the section stays hidden', () => {
    const answer = new Subject<Paged<ProductCard[]>>();
    products.mockReturnValue(answer);
    let received: Paged<ProductCard[]> | undefined;
    create()
      .first(SECTION)
      .subscribe((page) => (received = page));
    answer.error(new Error('offline'));
    expect(received?.items).toEqual([]);
  });
});
