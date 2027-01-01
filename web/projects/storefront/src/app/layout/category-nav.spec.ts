import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { CategoryNode } from '../core/api.types';
import { CategoryNavComponent } from './category-nav';

const cat = (id: number, slug: string, name_en: string, children: CategoryNode[] = []): CategoryNode => ({
  id,
  parent_id: null,
  slug,
  name_en,
  name_bn: null,
  description: null,
  image_url: null,
  icon_url: null,
  is_featured: true,
  seo_title: null,
  seo_description: null,
  children,
});

describe('CategoryNavComponent', () => {
  it('renders All Type Bra dropdown with subcategories and top-level category links', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(CategoryNavComponent);
    fixture.componentRef.setInput('categories', [
      cat(1, 'bra', 'Bras', [cat(2, 'padded-bra', 'Padded Bra'), cat(3, 'push-up-bra', 'Push Up Bra')]),
      cat(4, 'panty', 'Panty'),
    ]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const links = [...el.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    expect(el.textContent).toContain('All Type Bra');
    expect(links).toContain('/category/padded-bra');
    expect(links).toContain('/category/push-up-bra');
    expect(links).toContain('/category/panty');
  });
});
