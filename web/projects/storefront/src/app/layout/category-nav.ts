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
  'invisible absolute top-full z-50 min-w-56 rounded-md border border-line bg-white p-2 opacity-0 shadow-lg transition duration-200 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100';
const PANEL_LINK =
  'block rounded px-3 py-2 text-sm transition hover:bg-brand-50 hover:text-brand-600';

/** Desktop navigation: home, everything, what is new, what sells best, the categories with their types, the blog and the quick order form. */
@Component({
  selector: 'sc-category-nav',
  imports: [IconComponent, RouterLink, RouterLinkActive, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav [attr.aria-label]="'nav.categories' | t">
      <ul class="flex items-center justify-center gap-3 border-t border-line py-1 xl:gap-5">
        <li>
          <a
            routerLink="/"
            routerLinkActive="nav-link-active"
            [routerLinkActiveOptions]="{ exact: true }"
            class="nav-link"
            >{{ 'nav.home' | t }}</a
          >
        </li>
        <li>
          <a
            routerLink="/shop"
            routerLinkActive="nav-link-active"
            [routerLinkActiveOptions]="{ exact: true }"
            class="nav-link"
            >{{ 'header.shopAll' | t }}</a
          >
        </li>
        <li>
          <a
            routerLink="/shop"
            [queryParams]="{ sort: 'newest' }"
            routerLinkActive="nav-link-active"
            class="nav-link"
            >{{ 'header.newIn' | t }}</a
          >
        </li>
        <li>
          <a
            routerLink="/shop"
            [queryParams]="{ sort: 'best_selling' }"
            routerLinkActive="nav-link-active"
            class="nav-link"
            >{{ 'header.bestSellers' | t }}</a
          >
        </li>
        @for (category of inBar(); track category.id; let i = $index) {
          <li class="group relative" [class]="i < fitLg ? '' : 'hidden xl:block'">
            <a
              [routerLink]="['/category', category.slug]"
              routerLinkActive="nav-link-active"
              class="nav-link"
            >
              {{ name(category) }}
              @if (category.children.length) {
                <sc-icon
                  name="chevron-down"
                  class="size-4 transition-transform group-hover:rotate-180"
                />
              }
            </a>
            @if (category.children.length) {
              <ul [class]="panel + ' left-1/2 -translate-x-1/2'">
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
        @if (underMore().length) {
          <li class="group relative" [class]="categories().length > fitXl ? '' : 'xl:hidden'">
            <a routerLink="/categories" class="nav-link">
              {{ 'header.more' | t }}
              <sc-icon
                name="chevron-down"
                class="size-4 transition-transform group-hover:rotate-180"
              />
            </a>
            <ul [class]="panel + ' right-0'">
              @for (category of underMore(); track category.id; let i = $index) {
                <li [class]="i < fitXl - fitLg ? 'xl:hidden' : ''">
                  <a [routerLink]="['/category', category.slug]" [class]="panelLink">{{
                    name(category)
                  }}</a>
                </li>
              }
            </ul>
          </li>
        }
        <li>
          <a routerLink="/blog" routerLinkActive="nav-link-active" class="nav-link">{{
            'header.blog' | t
          }}</a>
        </li>
        <li>
          <a
            routerLink="/one-click-order"
            routerLinkActive="bg-brand-100"
            class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-4 py-2 text-xs font-bold text-plum transition hover:bg-brand-100"
          >
            <sc-icon name="zap" class="size-4 text-brand-500" />{{ 'header.oneClickOrder' | t }}
          </a>
        </li>
      </ul>
    </nav>
  `,
})
export class CategoryNavComponent {
  private readonly i18n = inject(I18nStore);
  readonly categories = input.required<readonly CategoryNode[]>();

  protected readonly inBar = computed(() => this.categories().slice(0, FIT_XL));
  protected readonly underMore = computed(() => this.categories().slice(FIT_LG));
  protected readonly fitLg = FIT_LG;
  protected readonly fitXl = FIT_XL;
  protected readonly panel = PANEL;
  protected readonly panelLink = PANEL_LINK;

  protected name(category: CategoryNode): string {
    return this.i18n.pick(category.name_en, category.name_bn);
  }
}
