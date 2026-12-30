import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ContentService } from '../../core/services';
import { BlogListPage } from './blog-list.page';

const page = (items: object[]) => ({ items, meta: { page: 1, limit: 12, total: items.length } });
const POST = {
  id: 1,
  slug: 'a',
  title: 'Soft care',
  excerpt: 'Short',
  cover_url: null,
  published_at: null,
};

describe('BlogListPage', () => {
  async function open(items: object[], topic?: string): Promise<ComponentFixture<BlogListPage>> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ContentService,
          useValue: {
            blogCategories: () => of([{ id: 3, slug: 'care', name: 'Care' }]),
            posts: () => of(page(items)),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(BlogListPage);
    fixture.componentRef.setInput('category', topic);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  const all = (f: ComponentFixture<BlogListPage>, selector: string): HTMLElement[] => [
    ...(f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector),
  ];

  it('lists the articles', async () => {
    const list = await open([POST]);

    expect(all(list, 'a[href="/blog/a"]')).toHaveLength(1);
  });

  it('marks the open topic and switches to another one', async () => {
    const list = await open([POST], 'care');
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const topics = all(list, '[aria-pressed]');

    expect(topics.map((t) => [t.textContent?.trim(), t.getAttribute('aria-pressed')])).toEqual([
      ['All Topics', 'false'],
      ['Care', 'true'],
    ]);
    topics[0].click();
    expect(go.mock.calls[0][1]).toMatchObject({ queryParams: { category: null, page: null } });
  });

  it('suggests another topic when a topic has no articles', async () => {
    expect((await open([], 'care')).nativeElement.textContent).toContain('Try another topic');
  });
});
