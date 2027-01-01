import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CategoryNode } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { TPipe } from '../../core/t.pipe';
import { CategoryArchComponent } from '../../shared/category-arch';
import { SectionHeadComponent } from '../../shared/section-head';
import { MAX_TOP_CATEGORY_TILES } from './home-helpers';
import { LiveClockComponent } from './live-clock';

/** Curated category tiles with soft blush halos and editorial spacing. */
@Component({
  selector: 'sc-style-tiles',
  imports: [CategoryArchComponent, LiveClockComponent, RouterLink, SectionHeadComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-8 block' },
  template: `
    <section class="container-sc" [attr.aria-label]="title()">
      <div class="rounded-3xl border border-line/55 bg-white p-4 shadow-sm sm:p-6">
        <sc-section-head [title]="title()">
          <sc-live-clock class="hidden md:inline-flex" />
          <a
            routerLink="/categories"
            class="inline-flex rounded-full border border-line/80 bg-brand-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-brand-500 md:hidden"
            >{{ 'home.allCategories' | t }}</a
          >
        </sc-section-head>
        <ul class="grid grid-cols-3 gap-2.5 sm:grid-cols-5 sm:gap-3.5 lg:grid-cols-6 xl:grid-cols-9">
          @for (c of shown(); track c.id) {
            <li>
              <a
                [routerLink]="['/category', c.slug]"
                class="group flex h-full flex-col items-center justify-start gap-2 rounded-2xl border border-line/45 bg-brand-50/45 p-2.5 text-center transition duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:bg-white hover:shadow-md sm:p-3"
              >
                <div
                  class="flex size-14 items-center justify-center overflow-hidden rounded-full border border-line/50 bg-white p-1 shadow-xs transition group-hover:border-brand-300 md:size-16"
                >
                  <sc-category-arch
                    [category]="c"
                    class="size-full rounded-full bg-transparent"
                  />
                </div>
                <span
                  class="line-clamp-2 text-[11.5px] font-semibold leading-snug text-plum transition-colors group-hover:text-brand-500 md:text-[12px]"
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
