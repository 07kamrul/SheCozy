import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CategoryNode } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { TPipe } from '../../core/t.pipe';
import { CategoryArchComponent } from '../../shared/category-arch';
import { SectionHeadComponent } from '../../shared/section-head';
import { LiveClockComponent } from './live-clock';

/** Two lines of six on a computer. The link beside the title leads to all categories. */
const MAX_TILES = 12;

/** "Shop by Style": the shop's categories as tiles with their picture, or a drawing while there is none. */
@Component({
  selector: 'sc-style-tiles',
  imports: [CategoryArchComponent, LiveClockComponent, RouterLink, SectionHeadComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-12 block' },
  template: `
    <section [attr.aria-label]="title()">
      <div class="container-sc">
        <sc-section-head [title]="title()" link="/categories" [linkText]="'home.allCategories' | t">
          <sc-live-clock class="mt-1 block" />
        </sc-section-head>
      </div>
      <!-- Two lines to swipe on a phone, all in view on a computer. -->
      <ul
        class="container-sc no-scrollbar grid auto-cols-[38%] grid-flow-col grid-rows-2 gap-3 overflow-x-auto pb-1 sm:grid-flow-row sm:grid-cols-4 sm:grid-rows-none sm:gap-4 lg:grid-cols-6"
      >
        @for (c of shown(); track c.id) {
          <li>
            <a
              [routerLink]="['/category', c.slug]"
              class="card-soft group flex h-full flex-col items-center gap-3 p-4 text-center transition hover:border-brand-500"
            >
              <sc-category-arch [category]="c" class="w-20 bg-cream" />
              <span
                class="text-sm font-bold leading-tight text-plum group-hover:text-brand-600 sm:text-base"
                >{{ i18n.pick(c.name_en, c.name_bn) }}</span
              >
            </a>
          </li>
        }
      </ul>
    </section>
  `,
})
export class StyleTilesComponent {
  protected readonly i18n = inject(I18nStore);
  readonly title = input.required<string>();
  readonly categories = input.required<readonly CategoryNode[]>();
  protected readonly shown = computed(() => this.categories().slice(0, MAX_TILES));
}
