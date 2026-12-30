import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { Category } from '../../core/api.types';
import { categoryGroups } from '../../core/category-tree';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { CategoryArchComponent } from '../../shared/category-arch';
import { PageHeadComponent } from '../../shared/page-head';
import { SectionHeadComponent } from '../../shared/section-head';
import { ErrorStateComponent } from '../../shared/state-views';

const GRID = 'grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-6';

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
    <div class="container-sc space-y-12 pt-10 sm:space-y-16 sm:pt-16">
      @if (tree.error()) {
        <sc-error [message]="'categories.failed' | t" (retry)="tree.reload()" />
      } @else if (!tree.hasValue()) {
        <div [class]="grid" aria-hidden="true">
          @for (i of skeletons; track i) {
            <div class="skeleton aspect-[4/5]"></div>
          }
        </div>
      } @else {
        @for (group of groups(tree.value()); track $index) {
          <section [attr.aria-label]="group.of ? name(group.of) : ('nav.categories' | t)">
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
                  <a [routerLink]="['/category', c.slug]" class="group block text-center">
                    <sc-category-arch [category]="c" class="bg-brand-50" />
                    <span
                      class="mt-2.5 block text-[13px] font-medium leading-tight transition-colors group-hover:text-brand-600 sm:text-[15px]"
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
  }

  protected name(category: Category): string {
    return this.i18n.pick(category.name_en, category.name_bn);
  }
}
