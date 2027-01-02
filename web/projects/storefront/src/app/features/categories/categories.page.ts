import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { Category } from '../../core/api.types';
import { categoryGroups } from '../../core/category-tree';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { StructuredData, breadcrumbJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { CategoryArchComponent } from '../../shared/category-arch';
import { PageHeadComponent } from '../../shared/page-head';
import { SectionHeadComponent } from '../../shared/section-head';
import { ErrorStateComponent } from '../../shared/state-views';

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 lg:grid-cols-6';
const TITLE = messageOf('home.allCategories');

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
            class="rounded-3xl border border-line/60 bg-white p-5 shadow-sm sm:p-7"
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
                    class="group flex h-full flex-col items-center gap-3 rounded-2xl border border-line/50 bg-brand-50/45 p-4 text-center transition duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:bg-white hover:shadow-md"
                  >
                    <div
                      class="flex size-16 items-center justify-center overflow-hidden rounded-full border border-line/50 bg-white p-1 shadow-xs transition group-hover:border-brand-300"
                    >
                      <sc-category-arch [category]="c" class="size-full rounded-full bg-transparent" />
                    </div>
                    <span
                      class="text-sm font-semibold leading-snug text-plum transition-colors group-hover:text-brand-500"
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
    inject(Seo).set(TITLE, {
      en: 'Browse every {store} category: bras, panties, nightwear, shapewear and more.',
      bn: '{store}-এর সব ক্যাটাগরি দেখুন: ব্রা, প্যান্টি, নাইটওয়্যার, শেপওয়্যার ও আরও অনেক কিছু।',
    });
    const ld = inject(StructuredData);
    const crumb = { name: TITLE.en, path: '/categories' };
    ld.set('breadcrumb', breadcrumbJsonLd(ld.origin, [crumb]));
    inject(DestroyRef).onDestroy(() => ld.set('breadcrumb', null));
  }

  protected name(category: Category): string {
    return this.i18n.pick(category.name_en, category.name_bn);
  }
}
