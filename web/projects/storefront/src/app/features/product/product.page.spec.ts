import { RESPONSE_INIT, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { Api, ApiFailure } from '../../core/api';
import { CategoryNode, ProductCard, ProductDetail, RelatedProducts } from '../../core/api.types';
import { CartStore } from '../../core/cart.store';
import { I18nStore } from '../../core/i18n.store';
import { PageContext } from '../../core/page-context';
import { CatalogService } from '../../core/services';
import { WishlistStore } from '../../core/wishlist.store';
import { ProductPage } from './product.page';

const LACE = { id: 2, slug: 'lace-bra', name_en: 'Lace Bras', name_bn: null, children: [] };
const TREE = [{ id: 1, slug: 'bras', name_en: 'Bras', name_bn: null, children: [LACE] }];
const PRODUCT = {
  id: 7,
  slug: 'rosie',
  name_en: 'Rosie Bra',
  name_bn: null,
  short_description: 'Soft lace.',
  description_html: null,
  brand: null,
  categories: [LACE],
  images: [
    { id: 1, url: '/media/rose.webp', alt: null, color_value_id: 20 },
    { id: 2, url: '/media/ivory.webp', alt: null, color_value_id: 21 },
  ],
  attributes: [
    {
      id: 2,
      code: 'color',
      name_en: 'Color',
      name_bn: null,
      display: 'button',
      values: [
        { id: 20, value: 'Rose', label_en: 'Rose', label_bn: null, color_hex: null },
        { id: 21, value: 'Ivory', label_en: 'Ivory', label_bn: null, color_hex: null },
      ],
    },
  ],
  variants: [20, 21].map((id) => ({
    id,
    sku: `R-${id}`,
    price: '850.00',
    compare_at_price: null,
    available: 9,
    in_stock: true,
    value_ids: [id],
  })),
  price_min: '850.00',
  price_max: '850.00',
  compare_at_price: null,
  discount_percent: 0,
  in_stock: true,
  avg_rating: '0',
  review_count: 0,
  tags: [],
  size_chart: null,
  seo_title: '',
  seo_description: null,
} as unknown as ProductDetail;
const card = (id: number): ProductCard =>
  ({ id, slug: `p${id}`, name_en: `Product ${id}`, price: '500.00', tags: [] }) as never;

describe('ProductPage', () => {
  let product: Observable<ProductDetail>;
  let related: RelatedProducts;
  const response = { status: 200 };

  beforeEach(() => {
    HTMLElement.prototype.scrollTo = (() => undefined) as typeof HTMLElement.prototype.scrollTo;
    product = of(PRODUCT);
    related = { related: [card(1)], top_selling: [card(2)] };
    response.status = 200;
    const none = of({ items: [], meta: { page: 1, limit: 5, total: 0 } });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RESPONSE_INIT, useValue: response },
        { provide: Api, useValue: { get: () => of([]) } },
        { provide: CartStore, useValue: { busy: signal(false), add: vi.fn() } },
        { provide: WishlistStore, useValue: { ids: signal(new Set()), toggle: vi.fn() } },
        {
          provide: CatalogService,
          useValue: {
            product: () => product,
            related: () => of(related),
            questions: () => none,
            products: () => none,
            categoryTree: () => of(TREE as unknown as CategoryNode[]),
          },
        },
      ],
    });
  });
  afterEach(() => Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo'));

  async function open(): Promise<ComponentFixture<ProductPage>> {
    const fixture = TestBed.createComponent(ProductPage);
    fixture.componentRef.setInput('slug', 'rosie');
    await fixture.whenStable();
    return fixture;
  }
  const host = (fixture: ComponentFixture<ProductPage>): HTMLElement => fixture.nativeElement;

  it('shows the way here through the whole menu', async () => {
    const page = await open();
    const crumbs = [...host(page).querySelectorAll('sc-breadcrumb li')];
    expect(crumbs.map((li) => li.textContent?.trim())).toEqual([
      'Home',
      'Bras',
      'Lace Bras',
      'Rosie Bra',
    ]);
  });

  it('brings the photos of the chosen colour to the front', async () => {
    const page = await open();
    const first = (): string | null | undefined =>
      host(page).querySelector('sc-product-gallery img')?.getAttribute('src');
    expect(first()).toContain('rose');
    [...host(page).querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Ivory')!
      .click();
    await page.whenStable();
    expect(first()).toContain('ivory');
  });

  it('answers 404 for a product that does not exist', async () => {
    product = throwError(() => new ApiFailure('NOT_FOUND', 'Product not found', 404));
    const page = await open();
    expect(host(page).querySelector('sc-not-found-page')).not.toBeNull();
    expect(response.status).toBe(404);
  });

  const offer = (): Record<string, any> =>
    JSON.parse(document.getElementById('ld-product')?.textContent ?? '{}').offers;

  it('tells search engines the 3 return days of the shop, and none for panties', async () => {
    const page = await open();
    expect(offer()['hasMerchantReturnPolicy'].merchantReturnDays).toBe(3);
    page.destroy();
    const panties = { ...LACE, slug: 'panties', name_en: 'Panties' };
    product = of({ ...PRODUCT, categories: [panties] } as unknown as ProductDetail);
    await open();
    expect(offer()['hasMerchantReturnPolicy'].returnPolicyCategory).toContain(
      'MerchantReturnNotPermitted',
    );
  });

  it('offers to try again after any other failure', async () => {
    product = throwError(() => new ApiFailure('HTTP_500', 'Something went wrong', 500));
    const page = await open();
    expect(host(page).querySelector('sc-error')?.textContent).toContain('Something went wrong');
    expect(response.status).toBe(200);
  });

  it('tells the chat button which product is open, and forgets it on leaving', async () => {
    const page = await open();
    const context = TestBed.inject(PageContext);
    expect(context.product()).toEqual({ name: 'Rosie Bra', path: '/product/rosie' });
    page.destroy();
    expect(context.product()).toBeNull();
  });

  it('uses the Bangla name in the title and for the chat button', async () => {
    TestBed.inject(I18nStore).set('bn');
    product = of({ ...PRODUCT, name_bn: 'রোজি ব্রা' } as ProductDetail);
    await open();
    expect(document.title).toBe('রোজি ব্রা – অনলাইনে কিনুন | শিকোজি');
    expect(TestBed.inject(PageContext).product()?.name).toBe('রোজি ব্রা');
    const image = document.querySelector('meta[property="og:image:alt"]');
    expect(image?.getAttribute('content')).toBe('রোজি ব্রা');
  });

  it('describes a photo by the Bangla name, unless staff wrote a text of its own', async () => {
    const images = ['Rosie Bra', 'Seen from behind', null].map((alt, i) => ({
      ...PRODUCT.images[0],
      id: i + 1,
      alt,
    }));
    product = of({ ...PRODUCT, images, name_bn: 'রোজি ব্রা' } as ProductDetail);
    TestBed.inject(I18nStore).set('bn');
    const page = await open();

    const texts = [...host(page).querySelectorAll('sc-product-gallery [role=group] img')].map(
      (img) => img.getAttribute('alt'),
    );
    expect(texts).toEqual(['রোজি ব্রা', 'Seen from behind', 'রোজি ব্রা']);
  });

  it('suggests products of the same kind, or best sellers when there are none', async () => {
    const names = async (): Promise<(string | undefined)[]> => {
      const page = await open();
      const [block] = await page.getDeferBlocks().then((blocks) => blocks.slice(-1));
      await block.render(2);
      const cards = [...host(page).querySelectorAll('sc-product-card h3')];
      return cards.map((h3) => h3.textContent?.trim());
    };
    expect(await names()).toEqual(['Product 1']);
    related = { related: [], top_selling: [card(2)] };
    expect(await names()).toEqual(['Product 2']);
  });
});
