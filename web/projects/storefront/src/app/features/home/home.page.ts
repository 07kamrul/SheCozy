import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { CategoryNode, HomeSection } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { SettingsStore } from '../../core/settings.store';
import { StructuredData, organizationJsonLd, websiteJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { ProductGridComponent } from '../../shared/product-grid';
import { RecentlyViewedComponent } from '../../shared/recently-viewed';
import { HomeHeroComponent } from './home-hero';
import { buildTopCategoryTiles } from './home-helpers';
import { LiveClockComponent } from './live-clock';
import { MoreToLoveComponent } from './more-to-love';
import { ProductSectionComponent } from './product-section';

const FALLBACK_LIMIT = 15;

/** Sections shown when the admin hasn't configured the home page yet. */
const DEFAULT_SECTIONS: HomeSection[] = [
  {
    id: -1,
    type: 'product_grid',
    title_en: 'New arrivals',
    title_bn: 'নতুন এসেছে',
    config: { sort: 'newest', limit: FALLBACK_LIMIT },
  },
  {
    id: -2,
    type: 'product_carousel',
    title_en: 'Best sellers',
    title_bn: 'সেরা বিক্রিত',
    config: { sort: 'best_selling', limit: 12 },
  },
];

@Component({
  selector: 'sc-home-page',
  imports: [
    RouterLink,
    HomeHeroComponent,
    LiveClockComponent,
    MoreToLoveComponent,
    ProductSectionComponent,
    ProductGridComponent,
    RecentlyViewedComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-4 sm:py-6">
      @if (home.isLoading()) {
        <div class="skeleton aspect-[16/7] w-full sm:aspect-[16/5]"></div>
      } @else {
        <sc-home-hero [banners]="banners()" [sideBanners]="sideBanners()" [categories]="tree()" />
        @if (!banners().length) {
          <section
            class="flex flex-col items-start justify-center gap-3 rounded-lg bg-gradient-to-r from-brand-500 to-brand-700 px-6 py-10 text-white sm:px-12 sm:py-16"
          >
            <p class="text-sm font-semibold uppercase tracking-widest text-brand-100">
              Comfort you can feel
            </p>
            <h1 class="max-w-xl text-3xl font-bold leading-tight sm:text-4xl">
              Lingerie &amp; nightwear, delivered discreetly
            </h1>
            <p class="max-w-lg text-brand-50">
              Cash on delivery across Bangladesh. Plain packaging, every time.
            </p>
            <div class="mt-2 flex flex-wrap gap-3">
              <a routerLink="/shop" class="btn bg-white text-brand-600 hover:bg-brand-50"
                >Shop now</a
              >
              <a
                routerLink="/one-click-order"
                class="btn border border-white/60 bg-white/10 text-white hover:bg-white/20"
                >✨ {{ 'header.oneClickOrder' | t }}</a
              >
            </div>
          </section>
        }
      }

      @if (tiles().length) {
        <section class="mt-8" aria-labelledby="cat-heading">
          <div class="mb-4 flex items-center justify-between border-b-2 border-brand-100 pb-2">
            <h2
              id="cat-heading"
              class="-mb-2.5 border-b-2 border-brand-500 pb-2 text-lg font-bold sm:text-xl"
            >
              {{ 'home.topCategories' | t }}
            </h2>
            <sc-live-clock />
          </div>
          <!-- Horizontal scroll on mobile, 9x2 grid on desktop matching reference -->
          <div
            class="-mx-3 flex gap-2.5 overflow-x-auto px-3 pb-2 sm:mx-0 sm:grid sm:grid-cols-6 sm:px-0 lg:grid-cols-9"
          >
            @for (c of tiles(); track c.id) {
              <a
                [routerLink]="['/category', c.slug]"
                class="group flex w-20 shrink-0 flex-col items-center gap-2 rounded-lg border border-line bg-white p-2.5 text-center transition hover:border-brand-400 hover:shadow-sm sm:w-auto"
              >
                <span
                  class="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-brand-100 bg-brand-50 transition group-hover:border-brand-500"
                >
                  @if (c.icon_url || c.image_url) {
                    <img
                      [src]="c.icon_url || c.image_url"
                      [alt]="i18n.pick(c.name_en, c.name_bn)"
                      class="h-full w-full object-cover"
                      loading="lazy"
                    />
                  } @else {
                    <span class="text-xl font-bold text-brand-500" aria-hidden="true">{{
                      c.name_en.charAt(0)
                    }}</span>
                  }
                </span>
                <span
                  class="line-clamp-2 text-[11px] font-semibold leading-tight group-hover:text-brand-600 sm:text-xs"
                  >{{ i18n.pick(c.name_en, c.name_bn) }}</span
                >
              </a>
            }
          </div>
        </section>
      }

      @for (s of sections(); track s.id) {
        @if (s.type === 'more_to_love') {
          @defer (on viewport; hydrate on viewport) {
            <sc-more-to-love [section]="s" />
          } @placeholder {
            <div class="mt-10">
              <div class="skeleton mx-auto mb-4 h-7 w-48"></div>
              <sc-product-grid [loading]="true" />
            </div>
          }
        } @else if (s.type !== 'banner_slider' && s.type !== 'category_tiles') {
          @defer (on viewport; hydrate on viewport) {
            <sc-product-section [section]="s" />
          } @placeholder {
            <div class="mt-10">
              <div class="skeleton mb-4 h-7 w-48"></div>
              <sc-product-grid [loading]="true" />
            </div>
          }
        }
      }

      <sc-recently-viewed />
    </div>
  `,
})
export class HomePage {
  private readonly catalog = inject(CatalogService);
  protected readonly i18n = inject(I18nStore);

  protected readonly home = rxResource({ stream: () => this.catalog.home() });
  protected readonly tree = toSignal(
    this.catalog.categoryTree().pipe(catchError(() => of([] as CategoryNode[]))),
    {
      initialValue: [] as CategoryNode[],
    },
  );

  protected readonly banners = computed(() =>
    this.home.hasValue() ? this.home.value().banners : [],
  );
  protected readonly sideBanners = computed(() =>
    this.home.hasValue() ? (this.home.value().side_banners ?? []) : [],
  );
  protected readonly sections = computed(() => {
    const configured = this.home.hasValue() ? this.home.value().sections : [];
    return configured.length ? configured : DEFAULT_SECTIONS;
  });
  protected readonly tiles = computed(() => buildTopCategoryTiles(this.tree()));

  constructor() {
    inject(Seo).set(null);
    const ld = inject(StructuredData);
    const { settings, brand } = inject(SettingsStore);
    effect(() => {
      ld.set('website', websiteJsonLd(ld.origin, brand()));
      ld.set('organization', organizationJsonLd(ld.origin, Object.values(settings().social_links), brand()));
    });
    inject(DestroyRef).onDestroy(() => {
      ld.set('website', null);
      ld.set('organization', null);
    });
  }
}
