import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Api } from '../../core/api';
import { ProductDetail } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';
import { ProductTabsComponent } from './product-tabs';

const PRODUCT = {
  slug: 'lace-bra',
  description_html: '<p>Soft lace.</p>',
  review_count: 1,
  brand: null,
  attributes: [],
  variants: [],
  categories: [],
} as unknown as ProductDetail;
const REVIEW = {
  id: 1,
  rating: 5,
  title: null,
  body: 'Fits well',
  is_verified_purchase: true,
  reply: null,
  author_name: 'Rina',
};

describe('ProductTabsComponent', () => {
  const reviews = vi.fn(() => of({ items: [REVIEW], meta: { page: 1, limit: 10, total: 1 } }));

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogService, useValue: { reviews } },
        { provide: Api, useValue: { get: () => of([]) } },
      ],
    });
  });

  async function create(product = PRODUCT): Promise<ComponentFixture<ProductTabsComponent>> {
    const fixture = TestBed.createComponent(ProductTabsComponent);
    fixture.componentRef.setInput('product', product);
    await fixture.whenStable();
    return fixture;
  }
  const host = (fixture: ComponentFixture<ProductTabsComponent>): HTMLElement =>
    fixture.nativeElement as HTMLElement;
  const tab = (fixture: ComponentFixture<ProductTabsComponent>, name: string): HTMLButtonElement =>
    [...host(fixture).querySelectorAll<HTMLButtonElement>('[role=tab]')].find((t) =>
      t.textContent?.includes(name),
    )!;
  const openPanel = (fixture: ComponentFixture<ProductTabsComponent>): string =>
    [...host(fixture).querySelectorAll<HTMLElement>('[role=tabpanel]')]
      .filter((panel) => !panel.hidden)
      .map((panel) => panel.textContent?.trim() ?? '')
      .join('|');

  it('starts with the description', async () => {
    const fixture = await create();
    expect(openPanel(fixture)).toContain('Soft lace.');
    expect(openPanel(fixture)).toContain('Product details');
    expect(tab(fixture, 'Description').getAttribute('aria-selected')).toBe('true');
  });

  it('shows the description of the chosen language, or the English one while there is no other', async () => {
    const fixture = await create({ ...PRODUCT, description_html_bn: '<p>নরম লেইস।</p>' });
    TestBed.inject(I18nStore).set('bn');
    await fixture.whenStable();
    expect(openPanel(fixture)).toContain('নরম লেইস।');
    expect(openPanel(fixture)).not.toContain('Soft lace.');

    fixture.componentRef.setInput('product', PRODUCT);
    await fixture.whenStable();
    expect(openPanel(fixture)).toContain('Soft lace.');
    TestBed.inject(I18nStore).set('en');
  });

  it('loads the reviews once, when they are opened', async () => {
    const fixture = await create();
    expect(reviews).not.toHaveBeenCalled();
    tab(fixture, 'Reviews (1)').click();
    await fixture.whenStable();
    expect(openPanel(fixture)).toContain('Fits well');
    tab(fixture, 'Description').click();
    await fixture.whenStable();
    tab(fixture, 'Reviews (1)').click();
    await fixture.whenStable();
    expect(reviews).toHaveBeenCalledTimes(1);
  });

  it('connects every tab with its panel', async () => {
    const fixture = await create();
    for (const button of host(fixture).querySelectorAll('[role=tab]')) {
      const panel = host(fixture).querySelector(`#${button.getAttribute('aria-controls')}`);
      expect(panel?.getAttribute('aria-labelledby')).toBe(button.id);
    }
  });
});
