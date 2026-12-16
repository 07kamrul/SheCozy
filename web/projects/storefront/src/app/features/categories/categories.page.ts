import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { ErrorStateComponent } from '../../shared/state-views';

/** S9: every top-level category with its children as image tiles. */
@Component({
  selector: 'sc-categories-page',
  imports: [RouterLink, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-4 sm:py-6">
      <h1 class="section-title">All categories</h1>
      @if (tree.error()) {
        <sc-error message="Could not load categories." (retry)="tree.reload()" />
      } @else if (!tree.hasValue()) {
        @for (i of [1, 2]; track i) {
          <div class="skeleton mb-3 mt-6 h-6 w-40"></div>
          <div class="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            @for (j of [1, 2, 3, 4, 5, 6]; track j) {
              <div class="skeleton aspect-square"></div>
            }
          </div>
        }
      } @else {
        @for (root of tree.value(); track root.id) {
          <section class="mt-6" [attr.aria-labelledby]="'cat-' + root.id">
            <div class="mb-3 flex items-end justify-between border-b border-line pb-2">
              <h2 [id]="'cat-' + root.id" class="text-base font-bold sm:text-lg">
                {{ root.name_en }}
              </h2>
              <a
                [routerLink]="['/category', root.slug]"
                class="text-sm font-semibold text-brand-600 hover:underline"
                >See all →</a
              >
            </div>
            <ul class="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              @for (c of root.children.length ? root.children : [root]; track c.id) {
                <li>
                  <a
                    [routerLink]="['/category', c.slug]"
                    class="group flex flex-col items-center gap-2 text-center"
                  >
                    <span
                      class="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-line bg-brand-50 transition group-hover:border-brand-400"
                    >
                      @if (c.image_url || c.icon_url) {
                        <img
                          [src]="c.image_url || c.icon_url"
                          [alt]="c.name_en"
                          class="h-full w-full object-cover"
                          loading="lazy"
                        />
                      } @else {
                        <span class="text-2xl font-bold text-brand-500" aria-hidden="true">{{
                          c.name_en.charAt(0)
                        }}</span>
                      }
                    </span>
                    <span class="text-xs font-semibold leading-tight group-hover:text-brand-600 sm:text-sm">{{
                      c.name_en
                    }}</span>
                  </a>
                </li>
              }
            </ul>
          </section>
        } @empty {
          <p class="py-10 text-center text-muted">No categories yet.</p>
        }
      }
    </div>
  `,
})
export class CategoriesPage {
  private readonly catalog = inject(CatalogService);
  protected readonly tree = rxResource({ stream: () => this.catalog.categoryTree() });

  constructor() {
    inject(Seo).set(
      'All categories',
      'Browse every SheCozy category: bras, panties, nightwear, shapewear and more.',
    );
  }
}
