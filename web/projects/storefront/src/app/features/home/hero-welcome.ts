import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { BUILT_IN_HERO } from '../../core/brand';
import { I18nStore } from '../../core/i18n.store';
import { SettingsStore } from '../../core/settings.store';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';

/** Top of the home page while the shop has no banner: its tagline beside a picture. */
@Component({
  selector: 'sc-hero-welcome',
  imports: [IconComponent, NgOptimizedImage, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="border-b border-line bg-linear-to-br from-brand-100 via-white to-brand-100">
      <div class="container-sc grid items-center gap-8 py-8 lg:grid-cols-2 lg:py-12">
        <div>
          <p class="badge border border-line bg-white text-plum">
            <sc-icon name="package" class="size-4 text-brand-500" />{{ 'hero.plainBox' | t }}
          </p>
          <h1 class="mt-4 text-[2rem]/[2.375rem] tracking-tight lg:text-[2.75rem]/[3.25rem]">
            {{ i18n.pick(brand().tagline_en, brand().tagline_bn) }}
          </h1>
          <p class="mt-3 max-w-xl text-base">{{ 'hero.text' | t }}</p>
          <div class="mt-6 flex flex-wrap gap-3">
            <a routerLink="/shop" class="btn-primary px-8">
              {{ 'hero.shopNow' | t }}<sc-icon name="arrow-right" class="size-4" />
            </a>
            <a routerLink="/page/size-guide" class="btn-quiet">
              <sc-icon name="ruler" class="size-4 text-brand-500" />{{ 'hero.findSize' | t }}
            </a>
          </div>
        </div>
        <div
          class="relative aspect-[16/9] overflow-hidden rounded-xl border border-line bg-brand-50 shadow-md"
        >
          <img
            [ngSrc]="photo"
            alt=""
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 40rem"
            class="object-cover"
          />
        </div>
      </div>
    </section>
  `,
})
export class HeroWelcomeComponent {
  protected readonly photo = BUILT_IN_HERO;
  protected readonly i18n = inject(I18nStore);
  protected readonly brand = inject(SettingsStore).brand;
}
