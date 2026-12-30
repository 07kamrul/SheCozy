import { RESPONSE_INIT } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { ApiFailure } from '../../core/api';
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
