import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CategoryNode } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { TPipe } from '../../core/t.pipe';
import { GarmentIconComponent } from '../../shared/garment-icon';
import { SectionHeadComponent } from '../../shared/section-head';
import { LiveClockComponent } from './live-clock';

/** Two lines of six on a computer. The link beside the title leads to all categories. */
const MAX_TILES = 12;

/** "Shop by Style": the shop's categories as arches with their picture, or a drawing while there is none. */
@Component({
  selector: 'sc-style-tiles',
  imports: [
    GarmentIconComponent,
    LiveClockComponent,
    NgOptimizedImage,
    RouterLink,
    SectionHeadComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-16 block sm:mt-24' },
  template: `
    <section
      class="lace-above lace-below bg-brand-100 py-10 [--lace-hole:var(--color-cream)] [--lace-size:1.75rem] [--lace:var(--color-brand-100)] sm:py-14"
      [attr.aria-label]="title()"
    >
      <div class="container-sc">
        <sc-section-head [title]="title()" link="/categories" [linkText]="'home.allCategories' | t">
          <sc-live-clock class="mt-1 block" />
        </sc-section-head>
      </div>
      <!-- Two lines to swipe on a phone, all in view on a computer. -->
      <ul
        class="container-sc no-scrollbar grid auto-cols-[27%] grid-flow-col grid-rows-2 gap-x-3 gap-y-5 overflow-x-auto pb-1 sm:grid-flow-row sm:grid-cols-4 sm:grid-rows-none sm:gap-x-5 sm:gap-y-7 lg:grid-cols-6"
      >
        @for (c of shown(); track c.id) {
          <li>
            <a [routerLink]="['/category', c.slug]" class="group block text-center">
              <span
                class="relative block aspect-[4/5] overflow-hidden rounded-[50%_50%_1rem_1rem/40%_40%_1rem_1rem] bg-cream text-brand-400 transition group-hover:shadow-md"
              >
                @if (c.icon_url || c.image_url; as picture) {
                  <img
                    [ngSrc]="picture"
                    alt=""
                    fill
                    sizes="(max-width: 640px) 27vw, 12rem"
                    class="object-cover transition duration-700 ease-out group-hover:scale-[1.05]"
                  />
                } @else {
                  <sc-garment-icon
                    [slug]="c.slug"
                    class="absolute inset-0 m-auto w-2/3 transition duration-500 ease-out group-hover:-translate-y-1"
                  />
                }
              </span>
              <span
                class="mt-2.5 block text-[13px] font-medium leading-tight transition-colors group-hover:text-brand-600 sm:text-[15px]"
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
