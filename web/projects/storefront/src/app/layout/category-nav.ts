import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { CategoryNode } from '../core/api.types';
import { I18nStore } from '../core/i18n.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';

/** How many categories fit in the bar at the lg and xl widths. The others are listed under "More". */
const FIT_LG = 2;
const FIT_XL = 4;

const PANEL =
  'invisible absolute left-0 top-full z-50 mt-1.5 min-w-[232px] rounded-2xl border border-line/70 bg-white/98 p-2 opacity-0 shadow-lg backdrop-blur-md transition duration-200 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100';
const PANEL_LINK =
  'block rounded-xl px-3.5 py-2 text-[12.5px] font-medium text-ink transition hover:bg-brand-100/80 hover:text-brand-500';

/** Primary horizontal editorial category navigation with dropdown panels. */
@Component({
  selector: 'sc-category-nav',
  imports: [IconComponent, RouterLink, RouterLinkActive, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav [attr.aria-label]="'nav.categories' | t">
      <ul class="flex flex-wrap items-center gap-x-3 gap-y-1 xl:gap-x-4">
        @for (category of visibleCategories(); track category.id) {
          <li class="group relative">
            <a
              [routerLink]="['/category', category.slug]"
              routerLinkActive="text-brand-500 border-brand-500"
              class="inline-flex min-h-9 items-center gap-1 whitespace-nowrap border-b-2 border-transparent py-1 text-[12.5px] font-semibold text-plum/90 transition-colors hover:text-brand-500"
            >
              {{ label(category) }}
              @if (category.children.length) {
                <sc-icon
                  name="chevron-down"
                  class="size-3.5 text-muted transition-transform duration-200 group-hover:rotate-180 group-hover:text-brand-500"
                />
              }
            </a>
            @if (category.children.length) {
              <ul [class]="panel">
                @for (child of category.children; track child.id) {
                  <li>
                    <a [routerLink]="['/category', child.slug]" [class]="panelLink">{{
                      name(child)
                    }}</a>
                  </li>
                }
              </ul>
            }
          </li>
        }
      </ul>
    </nav>
  `,
})
export class CategoryNavComponent {
  private readonly i18n = inject(I18nStore);
  readonly categories = input.required<readonly CategoryNode[]>();

  protected readonly visibleCategories = computed(() => this.categories().slice(0, 10));
  protected readonly panel = PANEL;
  protected readonly panelLink = PANEL_LINK;

  protected label(category: CategoryNode): string {
    if (
      category.children.length > 0 &&
      (category.slug === 'bra' || category.slug === 'bras' || category.slug === 'all-type-bra')
    ) {
      return this.i18n.locale() === 'bn' ? 'সব ধরনের ব্রা' : 'All Type Bra';
    }
    return this.name(category);
  }

  protected name(category: CategoryNode): string {
    return this.i18n.pick(category.name_en, category.name_bn);
  }
}
