import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { Banner, ProductCard } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { SettingsStore } from '../../core/settings.store';
import { BannerLinkComponent } from './banner-link';
import { HeroSliderComponent } from './hero-slider';
import { HeroWelcomeComponent } from './hero-welcome';

const MAX_SIDE_BANNERS = 2;

/** Top of the home page: the admin's banners, or a welcome with the shop's own products while there are none. */
@Component({
  selector: 'sc-home-hero',
  imports: [BannerLinkComponent, HeroSliderComponent, HeroWelcomeComponent, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (banners().length) {
      <div class="container-sc pt-4 sm:pt-6">
        <h1 class="sr-only">{{ i18n.pick(brand().tagline_en, brand().tagline_bn) }}</h1>
        <sc-hero-slider [banners]="banners()" />
      </div>
    } @else {
      <sc-hero-welcome [photos]="photos()" />
    }
    @if (sides().length) {
      <div
        class="container-sc grid gap-4 pt-6 sm:gap-5"
        [class]="sides().length > 1 ? 'sm:grid-cols-2' : 'sm:max-w-3xl'"
      >
        @for (side of sides(); track side.id) {
          <sc-banner-link
            [url]="side.link_url"
            class="group relative aspect-[16/5] overflow-hidden rounded-2xl bg-brand-50"
          >
            <img
              [ngSrc]="side.image_desktop"
              [alt]="side.title || i18n.t('home.offer')"
              fill
              sizes="(max-width: 640px) 100vw, 40rem"
              class="object-cover transition duration-700 ease-out group-hover:scale-[1.03]"
            />
          </sc-banner-link>
        }
      </div>
    }
  `,
})
export class HomeHeroComponent {
  protected readonly i18n = inject(I18nStore);
  protected readonly brand = inject(SettingsStore).brand;

  readonly banners = input<readonly Banner[]>([]);
  readonly sideBanners = input<readonly Banner[]>([]);
  readonly photos = input<readonly ProductCard[] | null>(null);

  protected readonly sides = computed(() => this.sideBanners().slice(0, MAX_SIDE_BANNERS));
}
