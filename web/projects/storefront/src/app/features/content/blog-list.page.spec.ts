import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { I18nStore } from '../../core/i18n.store';
import { ContentService } from '../../core/services';
import { BlogListPage } from './blog-list.page';

const page = (items: object[]) => ({ items, meta: { page: 1, limit: 12, total: items.length } });
const POST = {
  id: 1,
  slug: 'a',
  title: 'Soft care',
  excerpt: 'Short',
  cover_url: null,
  category_name: 'Care & Hygiene',
  published_at: '2026-01-05T06:00:00Z',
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

  it('shows an article in the language of the shopper, or as it is without a Bangla text', async () => {
    const translated = { ...POST, title_bn: 'নরম কাপড়ের যত্ন', excerpt_bn: 'অল্প কথায়' };
    const list = await open([translated, { ...POST, id: 2, slug: 'b' }]);
    const cards = (): string[] =>
      all(list, 'a[href^="/blog/"]').map((card) =>
        [...card.querySelectorAll('h2, h2 + p')]
          .map(({ textContent }) => textContent?.trim())
          .join(' | '),
      );
    expect(cards()).toEqual(['Soft care | Short', 'Soft care | Short']);

    TestBed.inject(I18nStore).set('bn');
    await list.whenStable();

    expect(cards()).toEqual(['নরম কাপড়ের যত্ন | অল্প কথায়', 'Soft care | Short']);
    expect(all(list, 'img').map((img) => img.getAttribute('alt'))[0]).toBe('নরম কাপড়ের যত্ন');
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

  it('names the topics the shop starts with and the date in Bangla', async () => {
    const list = await open([POST]);
    TestBed.inject(I18nStore).set('bn');
    await list.whenStable();

    expect(all(list, '[aria-pressed]').map((topic) => topic.textContent?.trim())).toEqual([
      'সব বিষয়',
      'Care', // one that staff added
    ]);
    const card = all(list, 'a[href="/blog/a"]')[0].textContent;
    expect(card).toContain('যত্ন ও পরিচ্ছন্নতা');
    expect(card).toContain('৫ জানুয়ারি ২০২৬');
    expect(list.nativeElement.textContent).toContain('শিকোজি জার্নাল');
  });

  it('suggests another topic when a topic has no articles', async () => {
    expect((await open([], 'care')).nativeElement.textContent).toContain('Try another topic');
  });
});
