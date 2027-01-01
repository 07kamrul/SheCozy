import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { Category } from '../../core/api.types';
import { categoryGroups } from '../../core/category-tree';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { StructuredData, breadcrumbJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { CategoryArchComponent } from '../../shared/category-arch';
import { PageHeadComponent } from '../../shared/page-head';
import { SectionHeadComponent } from '../../shared/section-head';
import { ErrorStateComponent } from '../../shared/state-views';

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 lg:grid-cols-6';

/** S9: every top-level category with its types. The ones without types come together at the end. */
@Component({
  selector: 'sc-categories-page',
  imports: [
    CategoryArchComponent,
    ErrorStateComponent,
    PageHeadComponent,
    RouterLink,
    SectionHeadComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sc-page-head [title]="'home.allCategories' | t" [text]="'categories.about' | t" />
    <div class="container-sc space-y-12 pt-8 sm:pt-12">
      @if (tree.error()) {
        <sc-error [message]="'categories.failed' | t" (retry)="tree.reload()" />
      } @else if (!tree.hasValue()) {
        <div [class]="grid" aria-hidden="true">
          @for (i of skeletons; track i) {
            <div class="skeleton aspect-square rounded-lg"></div>
          }
        </div>
      } @else {
        @for (group of groups(tree.value()); track $index) {
          <section
            class="rounded-[4px] border border-[#f0f0f3] bg-white p-4 shadow-sm sm:p-5"
            [attr.aria-label]="group.of ? name(group.of) : ('nav.categories' | t)"
          >
            @if (group.of; as parent) {
              <sc-section-head
                [title]="name(parent)"
                [link]="['/category', parent.slug]"
                [linkText]="'home.viewAll' | t"
              />
            }
            <ul [class]="grid">
              @for (c of group.items; track c.id) {
                <li>
                  <a
                    [routerLink]="['/category', c.slug]"
                    class="group flex h-full flex-col items-center gap-2.5 rounded-[10px] border border-[#f0f0f3] bg-white p-3.5 text-center shadow-[0_2px_5px_rgba(0,0,0,0.04)] transition hover:border-bs-pink hover:shadow-md"
                  >
                    <sc-category-arch [category]="c" class="size-16 rounded-md bg-transparent" />
                    <span
                      class="text-sm font-semibold leading-tight text-ink group-hover:text-bs-pink"
                      >{{ name(c) }}</span
                    >
                  </a>
                </li>
              }
            </ul>
          </section>
        } @empty {
          <p class="py-10 text-center text-muted">{{ 'categories.none' | t }}</p>
        }
      }
    </div>
  `,
})
export class CategoriesPage {
  private readonly catalog = inject(CatalogService);
  private readonly i18n = inject(I18nStore);
  protected readonly tree = rxResource({ stream: () => this.catalog.categoryTree() });
  protected readonly groups = categoryGroups;
  protected readonly grid = GRID;
  protected readonly skeletons = Array.from({ length: 12 }, (_, i) => i);

  constructor() {
    inject(Seo).set(
      'All categories',
      'Browse every {store} category: bras, panties, nightwear, shapewear and more.',
    );
    const ld = inject(StructuredData);
    ld.set(
      'breadcrumb',
      breadcrumbJsonLd(ld.origin, [
        { name: 'Home', path: '/' },
        { name: 'All categories', path: '/categories' },
      ]),
    );
    inject(DestroyRef).onDestroy(() => ld.set('breadcrumb', null));
  }

  protected name(category: Category): string {
    return this.i18n.pick(category.name_en, category.name_bn);
  }
}
