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
  'invisible absolute left-0 top-full z-50 min-w-[210px] rounded-[4px] border border-[#eeeeee] bg-white py-2 opacity-0 shadow-lg transition duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100';
const PANEL_LINK =
  'block px-4 py-1.5 text-[12.5px] font-medium text-[#222222] transition hover:bg-brand-100 hover:text-bs-pink';

/** Primary horizontal category navigation matching brashopbd.com: All Type Bra dropdown + top-level category links. */
@Component({
  selector: 'sc-category-nav',
  imports: [IconComponent, RouterLink, RouterLinkActive, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav [attr.aria-label]="'nav.categories' | t">
      <ul class="flex flex-wrap items-center gap-x-2.5 gap-y-1 xl:gap-x-3.5">
        @for (category of visibleCategories(); track category.id) {
          <li class="group relative">
            <a
              [routerLink]="['/category', category.slug]"
              routerLinkActive="text-bs-pink border-bs-pink"
              class="inline-flex min-h-9 items-center gap-1 whitespace-nowrap border-b-2 border-transparent py-1 text-[12px] font-semibold text-[#222222] transition-colors hover:text-bs-pink"
            >
              {{ label(category) }}
              @if (category.children.length) {
                <sc-icon
                  name="chevron-down"
                  class="size-3.5 transition-transform group-hover:rotate-180"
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
