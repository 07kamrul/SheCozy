import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CategoryNode } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { TPipe } from '../../core/t.pipe';
import { CategoryArchComponent } from '../../shared/category-arch';
import { SectionHeadComponent } from '../../shared/section-head';
import { MAX_TOP_CATEGORY_TILES } from './home-helpers';
import { LiveClockComponent } from './live-clock';

/** Top Categories: 18 square/rounded cards (9x2 desktop, 4-col mobile) with LED live clock on desktop. */
@Component({
  selector: 'sc-style-tiles',
  imports: [CategoryArchComponent, LiveClockComponent, RouterLink, SectionHeadComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-4 block' },
  template: `
    <section class="container-sc" [attr.aria-label]="title()">
      <div class="rounded-[4px] bg-white px-2.5 py-3 shadow-sm md:px-4 md:py-3.5">
        <sc-section-head [title]="title()">
          <sc-live-clock class="hidden md:inline-flex" />
          <a
            routerLink="/categories"
            class="inline-flex text-[12px] font-bold uppercase tracking-[0.5px] text-bs-pink md:hidden"
            >{{ 'home.allCategories' | t }}</a
          >
        </sc-section-head>
        <ul class="grid grid-cols-4 gap-1.5 sm:grid-cols-6 sm:gap-2.5 lg:grid-cols-9">
          @for (c of shown(); track c.id) {
            <li>
              <a
                [routerLink]="['/category', c.slug]"
                class="group flex h-[76px] flex-col items-center justify-center gap-1 rounded-[10px] border border-[#f0f0f3] bg-white p-1.5 text-center shadow-[0_2px_5px_rgba(0,0,0,0.04)] transition hover:border-bs-pink hover:shadow-md md:h-auto md:gap-2 md:p-2.5"
              >
                <sc-category-arch
                  [category]="c"
                  class="size-[30px] rounded-md bg-transparent md:size-[58px]"
                />
                <span
                  class="line-clamp-2 text-[10.5px] font-semibold leading-tight text-[#222222] group-hover:text-bs-pink md:text-[12px]"
                  >{{ i18n.pick(c.name_en, c.name_bn) }}</span
                >
              </a>
            </li>
          }
        </ul>
      </div>
    </section>
  `,
})
export class StyleTilesComponent {
  protected readonly i18n = inject(I18nStore);
  readonly title = input.required<string>();
  readonly categories = input.required<readonly CategoryNode[]>();
  protected readonly shown = computed(() => this.categories().slice(0, MAX_TOP_CATEGORY_TILES));
}
