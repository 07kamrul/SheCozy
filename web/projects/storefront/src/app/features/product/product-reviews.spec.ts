import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';
import { ProductReviewsComponent } from './product-reviews';

const REVIEW = {
  id: 1,
  rating: 5,
  title: null,
  body: 'Very soft.',
  author_name: 'nusrat de Silva',
  is_verified_purchase: true,
  reply: null,
};

describe('ProductReviewsComponent', () => {
  async function open(): Promise<ComponentFixture<ProductReviewsComponent>> {
    const items = [REVIEW, { ...REVIEW, id: 2, author_name: 'Customer' }];
    const reviews = { items, meta: { page: 1, limit: 10, total: 2 } };
    TestBed.configureTestingModule({
      providers: [{ provide: CatalogService, useValue: { reviews: () => of(reviews) } }],
    });
    const fixture = TestBed.createComponent(ProductReviewsComponent);
    fixture.componentRef.setInput('slug', 'lace-bra');
    await fixture.whenStable();
    return fixture;
  }

  it('shows names as they were typed, and a shopper without one in the language of the page', async () => {
    const page = await open();
    const names = (): (string | undefined)[] =>
      [...(page.nativeElement as HTMLElement).querySelectorAll('li span.font-bold')].map((name) =>
        name.textContent?.trim(),
      );
    expect(names()).toEqual(['nusrat de Silva', 'Customer']);

    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();

    expect(names()).toEqual(['nusrat de Silva', 'ক্রেতা']);
  });
});
