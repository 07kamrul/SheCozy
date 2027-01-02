import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of } from 'rxjs';

import { Api } from '../../core/api';
import { CategoryNode, HomePayload, HomeSection, Paged, ProductCard } from '../../core/api.types';
import { CatalogService, ProductQuery } from '../../core/services';
import { HomePage } from './home.page';

const PRODUCT: ProductCard = {
  id: 7,
  slug: 'cotton-bra',
  name_en: 'Cotton Bra',
  name_bn: null,
  image_url: '/media/products/bra.webp',
  price: '650.00',
  compare_at_price: null,
  discount_percent: 0,
  avg_rating: '0.0',
  review_count: 0,
  in_stock: true,
  tags: [],
};
const NIGHTWEAR = { id: 3, slug: 'nightwear', name_en: 'Nightwear', children: [] } as unknown;

const page = (items: ProductCard[]): Paged<ProductCard[]> => ({
  items,
  meta: { page: 1, limit: 12, total: items.length },
});
const section = (
  id: number,
  type: HomeSection['type'],
  title_en: string,
  config: HomeSection['config'] = {},
): HomeSection => ({ id, type, title_en, title_bn: null, config });

/** Reports everything as visible, a moment after it is asked. */
class SeesEverything {
  constructor(private readonly report: IntersectionObserverCallback) {}
  observe(target: Element): void {
    const entry = { isIntersecting: true, target } as IntersectionObserverEntry;
    setTimeout(() => this.report([entry], this as unknown as IntersectionObserver));
  }
  unobserve(): void {}
  disconnect(): void {}
}

describe('HomePage', () => {
  const catalog = {
    home: vi.fn<() => Observable<HomePayload>>(),
    categoryTree: () => of([NIGHTWEAR as CategoryNode]),
    products: vi.fn<(query: ProductQuery) => Observable<Paged<ProductCard[]>>>(),
  };

  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', SeesEverything);
    catalog.products.mockImplementation(() => of(page([PRODUCT])));
  });
  afterEach(() => vi.unstubAllGlobals());

  async function create(home: Observable<HomePayload>): Promise<ComponentFixture<HomePage>> {
    catalog.home.mockReturnValue(home);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogService, useValue: catalog },
        { provide: Api, useValue: { get: () => of({}) } },
      ],
    });
    const fixture = TestBed.createComponent(HomePage);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();
    return fixture;
  }

  const headings = (fixture: ComponentFixture<HomePage>): (string | undefined)[] =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('h2')].map((h) =>
      h.textContent?.trim(),
    );

  it('shows the sections in the order set in admin, each at its own place', async () => {
    const tiles = [{ title_en: 'Sleep & lounge', category: 'nightwear', icon: 'moon' }];
    const fixture = await create(
      of({
        banners: [],
        sections: [
          section(1, 'product_carousel', 'New Arrivals'),
          section(2, 'category_tiles', 'Shop by Moment', { tiles }),
          section(3, 'product_carousel', 'Trending', { sold: true }),
          section(4, 'category_tiles', 'Shop by Style'),
          section(5, 'more_to_love', 'More to Love'),
        ],
      }),
    );
    expect(headings(fixture).slice(0, 5)).toEqual([
      'New Arrivals',
      'Shop by Moment',
      'Trending',
      'Shop by Style',
      'More to Love',
    ]);
  });

  it('keeps the categories below the banner when admin has no section for them', async () => {
    const sections = [section(1, 'product_grid', 'Eid picks')];
    const fixture = await create(of({ banners: [], sections }));
    expect(headings(fixture).slice(0, 2)).toEqual(['Curated Categories', 'Eid picks']);
  });

  it('waits for the answer instead of showing sections nobody has set up', async () => {
    const fixture = await create(NEVER);
    expect(headings(fixture)).not.toContain('New Arrival');
  });

  it('has sections of its own for a shop without any', async () => {
    const fixture = await create(of({ banners: [], sections: [] }));
    expect(headings(fixture).slice(0, 4)).toEqual([
      'Top Categories',
      'More to Love',
      'New Arrival',
      'Featured Products',
    ]);
  });

  it('leaves out a section without products', async () => {
    catalog.products.mockImplementation((query) =>
      of(page(query.sort === 'best_selling' ? [] : [PRODUCT])),
    );
    const fixture = await create(of({ banners: [], sections: [] }));
    expect(headings(fixture)).not.toContain('Featured Products');
    expect(headings(fixture)).toContain('New Arrival');
  });

  it('says that new products are coming while nothing is on sale', async () => {
    catalog.products.mockImplementation(() => of(page([])));
    const empty = await create(of({ banners: [], sections: [] }));
    expect(headings(empty)).toContain('Our new collection is on its way');
  });

  it('does not say so when only the first section is empty', async () => {
    catalog.products.mockImplementation((query) => of(page(query.tag ? [] : [PRODUCT])));
    const sections = [section(1, 'product_grid', 'Eid picks', { tag: 'eid' })];
    const fixture = await create(of({ banners: [], sections }));
    expect(headings(fixture)).not.toContain('Our new collection is on its way');
  });

  it('has one main heading, with and without banners', async () => {
    const banner = { id: 1, title: 'Eid', image_desktop: '/a.webp', image_mobile: null };
    for (const banners of [[], [{ ...banner, link_url: null }]]) {
      const fixture = await create(of({ banners, sections: [] }));
      const main = (fixture.nativeElement as HTMLElement).querySelectorAll('h1');
      expect([...main].map((h) => h.textContent?.trim())).toEqual(['Comfort that feels like you']);
      TestBed.resetTestingModule();
    }
  });
});
