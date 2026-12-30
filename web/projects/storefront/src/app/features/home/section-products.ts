import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of, shareReplay } from 'rxjs';

import { HomeSection, Paged, ProductCard } from '../../core/api.types';
import { PageData } from '../../core/page-data';
import { CatalogService } from '../../core/services';
import { sectionQuery, showsProducts } from './home-sections';

const NO_PRODUCTS: Paged<ProductCard[]> = { items: [], meta: { page: 1, limit: 0, total: 0 } };

/**
 * First products of every home section. A section further down starts up in the browser only when it is
 * scrolled into view. It gets its products from here at once, so the cards the server drew stay in place
 * instead of being replaced by grey boxes and loaded a second time.
 */
@Injectable()
export class SectionProducts {
  private readonly catalog = inject(CatalogService);
  private readonly pageData = inject(PageData);
  private readonly pages = new Map<number, Observable<Paged<ProductCard[]>>>();

  first(section: HomeSection): Observable<Paged<ProductCard[]>> {
    const known = this.pages.get(section.id);
    if (known) return known;
    const load = this.catalog.products({ ...sectionQuery(section), page: 1 });
    const page = this.pageData.handOver(`section-${section.id}`, load).pipe(
      catchError(() => of(NO_PRODUCTS)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.pages.set(section.id, page);
    return page;
  }

  /** Call while the app starts on a page from the server: only then the answers are still at hand. */
  keep(sections: readonly HomeSection[]): void {
    sections.filter(showsProducts).forEach((section) => this.first(section).subscribe());
  }
}
