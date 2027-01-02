import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { I18nStore } from '../../core/i18n.store';
import { CatalogService, Collection } from '../../core/services';
import { wordsOf } from '../../testing/words-of';
import { CollectionPage } from './collection.page';

const EID = { name: 'Eid Edit', name_bn: 'ঈদ কালেকশন', banner_url: null, products: [] };

describe('CollectionPage', () => {
  async function open(collection: object): Promise<HTMLElement> {
    const answer = { items: collection as Collection, meta: { page: 1, limit: 24, total: 0 } };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogService, useValue: { collection: () => of(answer) } },
      ],
    });
    TestBed.inject(I18nStore).set('bn');
    const fixture = TestBed.createComponent(CollectionPage);
    fixture.componentRef.setInput('slug', 'eid');
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('has its Bangla name on Bangla pages, and its English one for search engines', async () => {
    const page = await open(EID);

    expect(wordsOf(page.querySelector('h1'))).toBe('ঈদ কালেকশন');
    expect(document.title).toContain('ঈদ কালেকশন');
    expect(document.getElementById('ld-breadcrumb')?.textContent).toContain('Eid Edit');
  });

  it('keeps the name that staff gave when there is no Bangla one', async () => {
    const page = await open({ ...EID, name_bn: null });

    expect(wordsOf(page.querySelector('h1'))).toBe('Eid Edit');
  });
});
