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
    <section
      class="relative overflow-hidden border-b border-line/60 bg-linear-to-br from-brand-100 via-cream to-champagne-soft/60"
    >
      <div class="container-sc grid items-center gap-10 py-10 lg:grid-cols-2 lg:py-16">
        <div>
          <p
            class="badge border border-champagne-border bg-white/90 text-plum shadow-xs"
          >
            <sc-icon name="package" class="size-4 text-brand-500" />{{ 'hero.plainBox' | t }}
          </p>
          <h1
            class="mt-5 font-serif text-[2.25rem]/[2.65rem] font-semibold tracking-tight text-plum lg:text-[3.25rem]/[3.75rem]"
          >
            {{ i18n.pick(brand().tagline_en, brand().tagline_bn) }}
          </h1>
          <p class="mt-4 max-w-xl text-base leading-relaxed text-muted">{{ 'hero.text' | t }}</p>
          <div class="mt-7 flex flex-wrap gap-3">
            <a routerLink="/shop" class="btn-primary px-8">
              {{ 'hero.shopNow' | t }}<sc-icon name="arrow-right" class="size-4" />
            </a>
            <a routerLink="/page/size-guide" class="btn-quiet px-6">
              <sc-icon name="ruler" class="size-4 text-brand-500" />{{ 'hero.findSize' | t }}
            </a>
          </div>
        </div>
        <div
          class="relative aspect-[16/10] overflow-hidden rounded-3xl border border-line/60 bg-brand-50 shadow-lg"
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
