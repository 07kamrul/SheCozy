import { RESPONSE_INIT } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { ApiFailure } from '../../core/api';
import { I18nStore } from '../../core/i18n.store';
import { ContentService } from '../../core/services';
import { BlogPostPage } from './blog-post.page';

const POST = {
  slug: 'soft-care',
  title: 'Caring for soft fabrics',
  excerpt: 'Wash cool, dry flat.',
  content_html: '<p>Wash cool.</p>',
  cover_url: null,
  published_at: '2026-01-05T00:00:00Z',
};

describe('BlogPostPage', () => {
  const response: ResponseInit = {};

  async function open(answer: Observable<unknown>): Promise<ComponentFixture<BlogPostPage>> {
    delete response.status;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ContentService, useValue: { post: () => answer } },
        { provide: RESPONSE_INIT, useValue: response },
      ],
    });
    const fixture = TestBed.createComponent(BlogPostPage);
    fixture.componentRef.setInput('slug', 'soft-care');
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  const h1 = (page: ComponentFixture<BlogPostPage>): string | undefined =>
    (page.nativeElement as HTMLElement).querySelector('h1')?.textContent?.trim();

  it('shows the article with a way back to the others', async () => {
    const page = await open(of(POST));

    expect(h1(page)).toBe('Caring for soft fabrics');
    expect((page.nativeElement as HTMLElement).querySelector('a[href="/blog"]')).not.toBeNull();
    expect(response.status).toBeUndefined();
  });

  it('shows the Bangla text on Bangla pages, in the browser tab and to search engines too', async () => {
    const page = await open(
      of({
        ...POST,
        seo_title: 'Fabric care tips',
        seo_description: 'How to wash soft fabrics.',
        title_bn: 'নরম কাপড়ের যত্ন',
        excerpt_bn: 'ঠান্ডা পানিতে ধুয়ে বিছিয়ে শুকান।',
        content_html_bn: '<p>ঠান্ডা পানিতে ধোবেন।</p>',
      }),
    );
    const shown = (): (string | null | undefined)[] => [
      h1(page),
      page.nativeElement.querySelector('h1 + p')?.textContent.trim(),
      page.nativeElement.querySelector('.prose-sc')?.textContent.trim(),
      document.title,
      document.querySelector('meta[name=description]')?.getAttribute('content'),
    ];
    expect(shown()).toEqual([
      'Caring for soft fabrics',
      'Wash cool, dry flat.',
      'Wash cool.',
      'Fabric care tips | SheCozy',
      'How to wash soft fabrics.',
    ]);

    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();

    expect(shown()).toEqual([
      'নরম কাপড়ের যত্ন',
      'ঠান্ডা পানিতে ধুয়ে বিছিয়ে শুকান।',
      'ঠান্ডা পানিতে ধোবেন।',
      'নরম কাপড়ের যত্ন | শিকোজি',
      'ঠান্ডা পানিতে ধুয়ে বিছিয়ে শুকান।',
    ]);
  });

  it('shows an article without a Bangla text as it is', async () => {
    const page = await open(
      of({ ...POST, title_bn: null, excerpt_bn: null, content_html_bn: null }),
    );
    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();

    expect(h1(page)).toBe('Caring for soft fabrics');
    expect(page.nativeElement.querySelector('.prose-sc')?.textContent).toBe('Wash cool.');
    expect(document.title).toBe('Caring for soft fabrics | শিকোজি');
  });

  it('writes the date as the language of the shopper does', async () => {
    const page = await open(of(POST));
    expect(page.nativeElement.textContent).toContain('5 January 2026');

    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();

    expect(page.nativeElement.textContent).toContain('৫ জানুয়ারি ২০২৬');
  });

  it('answers "not found" for an unknown address, so search engines drop it', async () => {
    const page = await open(throwError(() => new ApiFailure('NOT_FOUND', 'Post not found', 404)));

    expect((page.nativeElement as HTMLElement).querySelector('sc-not-found-page')).not.toBeNull();
    expect(response.status).toBe(404);
  });

  it('offers to try again when loading failed', async () => {
    const page = await open(throwError(() => new ApiFailure('X', 'Something went wrong', 500)));

    expect((page.nativeElement as HTMLElement).querySelector('sc-error button')).not.toBeNull();
    expect(response.status).toBeUndefined();
  });
});
