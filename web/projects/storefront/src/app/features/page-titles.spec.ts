import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of } from 'rxjs';

import { Api } from '../core/api';
import { CmsPage } from '../core/api.types';
import { I18nStore } from '../core/i18n.store';
import { CategoriesPage } from './categories/categories.page';
import { ComparePage } from './compare/compare.page';
import { ContactPage } from './contact/contact.page';
import { BlogListPage } from './content/blog-list.page';
import { CmsPageComponent } from './content/cms.page';
import { FaqPage } from './content/faq.page';
import { NotFoundPage } from './content/not-found.page';

const PAGES: readonly [string, Type<unknown>][] = [
  ['All categories', CategoriesPage],
  ['Blog', BlogListPage],
  ['FAQ', FaqPage],
  ['Contact us', ContactPage],
  ['Compare products', ComparePage],
  ['Page not found', NotFoundPage],
];
const RETURNS: CmsPage = {
  slug: 'return-policy',
  title_en: 'Return policy',
  title_bn: 'রিটার্ন পলিসি',
  content_en: '<h2>Time</h2><p>Tell us within 3 days.</p>',
  content_bn: '<h2>সময়</h2><p>৩ দিনের মধ্যে জানান।</p>',
  seo_description: 'How returns work.',
};
const LATIN = /[a-z]/i;

describe('the title and description of a page', () => {
  const description = (): string =>
    document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';

  function open<T>(page: Type<T>, answer: Observable<unknown> = NEVER): ComponentFixture<T> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Api, useValue: { get: () => answer, getPaged: () => NEVER } },
      ],
    });
    return TestBed.createComponent(page);
  }
  function switchToBangla(): void {
    TestBed.inject(I18nStore).set('bn');
    TestBed.tick();
  }

  it.each(PAGES)('"%s" follows the language of the shopper', (title, page) => {
    open(page);
    TestBed.tick();
    expect(document.title).toBe(`${title} | SheCozy`);

    switchToBangla();

    expect(document.title).toMatch(/ \| শিকোজি$/);
    expect(document.title).not.toMatch(LATIN);
    expect(description()).not.toMatch(LATIN);
  });

  it('describes a page of the shop with its Bangla text when staff wrote an English summary', async () => {
    const page = open(CmsPageComponent, of(RETURNS));
    page.componentRef.setInput('slug', 'return-policy');
    await page.whenStable();
    expect(description()).toBe('How returns work.');

    switchToBangla();

    expect(document.title).toBe('রিটার্ন পলিসি | শিকোজি');
    expect(description()).toBe('সময় ৩ দিনের মধ্যে জানান।');
  });
});
