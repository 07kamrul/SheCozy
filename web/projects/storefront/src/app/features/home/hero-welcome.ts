import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ProductCard } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { SettingsStore } from '../../core/settings.store';
import { TPipe } from '../../core/t.pipe';
import { GarmentIconComponent } from '../../shared/garment-icon';
import { IconComponent } from '../../shared/icon';

/** Drawings for arches that have no photo yet. */
const DRAWINGS = ['nightwear', 'bra', 'robe'] as const;
/** The middle arch is the largest, so it gets the first photo. */
const MIDDLE = 1;
const PHOTO_OF_ARCH = [1, 0, 2] as const;

/** Top of the home page while the shop has no banner: its tagline beside three of its own products. */
@Component({
  selector: 'sc-hero-welcome',
  imports: [GarmentIconComponent, IconComponent, NgOptimizedImage, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="lace-below bg-brand-100 [--lace-hole:var(--color-cream)] [--lace-size:1.75rem] [--lace:var(--color-brand-100)]"
    >
      <div
        class="container-sc grid items-end gap-x-14 gap-y-9 pt-10 sm:pt-14 lg:grid-cols-[1fr_1.2fr] lg:pt-16"
      >
        <div class="text-center lg:pb-20 lg:text-left">
          <h1 class="text-[40px] leading-[1.08] sm:text-6xl lg:text-[64px]">
            {{ i18n.pick(brand().tagline_en, brand().tagline_bn) }}
          </h1>
          <p class="mx-auto mt-4 max-w-md text-base leading-relaxed sm:text-lg lg:mx-0">
            {{ 'hero.text' | t }}
          </p>
          <div class="mt-6 flex flex-wrap justify-center gap-3 lg:justify-start">
            <a routerLink="/shop" [queryParams]="{ sort: 'newest' }" class="btn-primary px-7">{{
              'hero.shopNew' | t
            }}</a>
            <a routerLink="/one-click-order" class="btn-outline">
              <sc-icon name="zap" class="size-4" />{{ 'header.oneClickOrder' | t }}
            </a>
          </div>
        </div>

        <div
          class="mx-auto grid w-full max-w-xl grid-cols-3 items-end gap-3 sm:gap-5 lg:max-w-none"
        >
          @for (arch of arches(); track $index; let i = $index) {
            <div
              class="rounded-t-full border border-b-0 border-white p-1.5 pb-0 sm:p-2 sm:pb-0"
              [class]="i === MIDDLE ? 'aspect-[1/1.7]' : 'aspect-[1/1.35]'"
            >
              <div class="relative size-full overflow-hidden rounded-t-full bg-brand-50">
                @if (arch.product; as p) {
                  <a [routerLink]="['/product', p.slug]" class="group block size-full">
                    <img
                      [ngSrc]="p.image_url!"
                      [alt]="i18n.pick(p.name_en, p.name_bn)"
                      fill
                      [priority]="i === MIDDLE"
                      sizes="(max-width: 1024px) 33vw, 15rem"
                      class="object-cover transition duration-700 ease-out group-hover:scale-[1.05]"
                    />
                  </a>
                } @else if (photos()) {
                  <sc-garment-icon
                    [slug]="arch.drawing"
                    class="absolute inset-x-0 bottom-[14%] mx-auto size-3/5 text-brand-400"
                  />
                }
              </div>
            </div>
          }
        </div>
      </div>
    </section>
  `,
})
export class HeroWelcomeComponent {
  protected readonly i18n = inject(I18nStore);
  protected readonly brand = inject(SettingsStore).brand;
  protected readonly MIDDLE = MIDDLE;

  /** Products to show; null while they load, so that no drawing flashes up before a photo. */
  readonly photos = input.required<readonly ProductCard[] | null>();

  protected readonly arches = computed(() => {
    // The last ones of the list, because the first ones often follow right below in New Arrivals.
    const withPhoto = (this.photos() ?? []).filter((p) => p.image_url).slice(-DRAWINGS.length);
    return DRAWINGS.map((drawing, i) => ({
      drawing,
      product: withPhoto[PHOTO_OF_ARCH[i]] ?? null,
    }));
  });
}
