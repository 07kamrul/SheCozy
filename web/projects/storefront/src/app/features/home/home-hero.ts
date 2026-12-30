import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { Banner, CategoryNode } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { HeroSliderComponent } from './hero-slider';

const MAX_SIDE_BANNERS = 2;
const MAX_CATEGORY_LINKS = 12;

/**
 * D2 desktop hero: category list | slider | up to two side banners on lg+.
 * Below lg only the slider shows, exactly as before.
 */
@Component({
  selector: 'sc-home-hero',
  imports: [RouterLink, NgOptimizedImage, HeroSliderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lg:grid lg:gap-4" [class]="gridClass()">
      @if (categories().length) {
        <nav class="relative hidden lg:block" aria-label="Shop by category">
          <ul
            class="absolute inset-0 overflow-y-auto rounded-lg border border-line bg-white py-1 text-sm"
          >
            @for (c of categoryLinks(); track c.id) {
              <li>
                <a
                  [routerLink]="['/category', c.slug]"
                  class="flex items-center justify-between px-4 py-2 hover:bg-brand-50 hover:text-brand-600"
                >
                  {{ c.name_en }}
                  @if (c.children.length) {
                    <span class="text-muted" aria-hidden="true">›</span>
                  }
                </a>
              </li>
            }
            <li>
              <a
                routerLink="/categories"
                class="block px-4 py-2 font-semibold text-brand-600 hover:underline"
                >All categories →</a
              >
            </li>
          </ul>
        </nav>
      }
      <div class="min-w-0"><sc-hero-slider [banners]="banners()" /></div>
      @if (sides().length) {
        <div class="hidden flex-col gap-4 lg:flex">
          @for (b of sides(); track b.id) {
            <a
              [routerLink]="b.link_url || '/shop'"
              class="relative block flex-1 overflow-hidden rounded-lg bg-brand-50"
            >
              <img
                [ngSrc]="b.image_desktop"
                [alt]="b.title || i18n.t('home.offer')"
                fill
                sizes="16rem"
                class="object-cover transition duration-300 hover:scale-105"
              />
            </a>
          }
        </div>
      }
    </div>
  `,
})
export class HomeHeroComponent {
  protected readonly i18n = inject(I18nStore);
  readonly banners = input<Banner[]>([]);
  readonly sideBanners = input<Banner[]>([]);
  readonly categories = input<CategoryNode[]>([]);

  protected readonly sides = computed(() => this.sideBanners().slice(0, MAX_SIDE_BANNERS));
  protected readonly categoryLinks = computed(() =>
    this.categories().slice(0, MAX_CATEGORY_LINKS),
  );
  protected readonly gridClass = computed(() => {
    const left = this.categories().length > 0;
    const right = this.sides().length > 0;
    if (left && right) return 'lg:grid-cols-[13rem_minmax(0,1fr)_16rem]';
    if (left) return 'lg:grid-cols-[13rem_minmax(0,1fr)]';
    if (right) return 'lg:grid-cols-[minmax(0,1fr)_16rem]';
    return '';
  });
}
