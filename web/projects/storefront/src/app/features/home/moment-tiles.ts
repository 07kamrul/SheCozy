import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CategoryNode, HomeTile } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { GarmentIconComponent } from '../../shared/garment-icon';
import { IconComponent } from '../../shared/icon';
import { SectionHeadComponent } from '../../shared/section-head';
import { momentTiles } from './home-sections';

/** Backgrounds of tiles without a photo, one after the other. */
const SHADES = [
  'bg-brand-100 text-ink',
  'bg-plum text-brand-50',
  'bg-gray-200 text-ink',
  'bg-brand-200 text-ink',
  'bg-white text-ink',
] as const;
const PHOTO = 'bg-plum text-white';
const MAX_COLUMNS = 6;

/** "Shop by Moment": links with a photo or drawing, chosen by the admin in the settings of the section. */
@Component({
  selector: 'sc-moment-tiles',
  imports: [
    GarmentIconComponent,
    IconComponent,
    NgOptimizedImage,
    RouterLink,
    SectionHeadComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shown().length) {
      <section class="container-sc mt-12" [attr.aria-label]="title()">
        <sc-section-head [title]="title()" />
        <div
          class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[repeat(var(--columns),minmax(0,1fr))]"
          [style.--columns]="columns()"
        >
          @for (tile of shown(); track tile.category + tile.title_en) {
            <a
              [routerLink]="['/category', tile.category]"
              class="group relative flex flex-col justify-end overflow-hidden rounded-lg p-4 sm:p-5 lg:aspect-[4/5]"
              [class]="tile.look"
            >
              @if (tile.image_url; as photo) {
                <img
                  [ngSrc]="photo"
                  alt=""
                  fill
                  sizes="(max-width: 1024px) 50vw, 20rem"
                  class="object-cover transition duration-700 ease-out group-hover:scale-[1.04]"
                />
                <span
                  class="absolute inset-0 bg-linear-to-t from-plum/85 via-plum/25 to-transparent"
                ></span>
              } @else {
                <sc-icon
                  [name]="tile.icon"
                  class="absolute left-4 top-4 size-6 sm:left-5 sm:top-5"
                />
                <sc-garment-icon
                  [slug]="tile.category"
                  class="absolute right-3 top-3 size-24 opacity-55 transition duration-500 ease-out group-hover:-translate-x-1.5 group-hover:opacity-90 sm:right-4 sm:top-4 sm:size-32"
                />
              }
              <span class="relative flex items-end justify-between gap-2">
                <span class="font-serif text-xl font-semibold leading-tight sm:text-2xl">{{
                  tile.title
                }}</span>
                <sc-icon
                  name="arrow-right"
                  class="mb-0.5 size-5 transition-transform group-hover:translate-x-1"
                />
              </span>
            </a>
          }
        </div>
      </section>
    }
  `,
})
export class MomentTilesComponent {
  private readonly i18n = inject(I18nStore);
  readonly title = input.required<string>();
  /** As typed in the settings of the section. */
  readonly saved = input.required<readonly HomeTile[]>();
  readonly categories = input.required<readonly CategoryNode[]>();

  private readonly tiles = computed(() => momentTiles(this.saved(), this.categories()));
  protected readonly columns = computed(() => Math.min(this.tiles().length, MAX_COLUMNS));
  protected readonly shown = computed(() => {
    const isOdd = this.tiles().length % 2 === 1;
    return this.tiles().map((tile, i) => ({
      ...tile,
      title: this.i18n.pick(tile.title_en, tile.title_bn),
      // On phones two tiles share a line, so with an odd number the first one takes a line of its own.
      look: `${tile.image_url ? PHOTO : SHADES[i % SHADES.length]} ${
        isOdd && i === 0 ? 'max-lg:col-span-2 max-lg:aspect-[2/1]' : 'max-lg:aspect-[4/5]'
      }`,
    }));
  });
}
