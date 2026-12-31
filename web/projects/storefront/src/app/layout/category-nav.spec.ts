import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { CategoryNavComponent } from './category-nav';

describe('CategoryNavComponent', () => {
  it('links to the newest and the best selling products', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(CategoryNavComponent);
    fixture.componentRef.setInput('categories', []);
    await fixture.whenStable();
    const links = (fixture.nativeElement as HTMLElement).querySelectorAll('a');
    const targets = [...links].map((link) => link.getAttribute('href'));
    expect(targets).toContain('/shop?sort=newest');
    expect(targets).toContain('/shop?sort=best_selling');
  });
});
