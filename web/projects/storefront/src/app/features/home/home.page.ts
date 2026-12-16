import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { CategoryNode, HomeSection } from '../../core/api.types';
import { RecentlyViewedComponent } from '../../shared/recently-viewed';
import { Seo } from '../../core/seo';
import { SettingsStore } from '../../core/settings.store';
import { StructuredData, organizationJsonLd, websiteJsonLd } from '../../core/structured-data';
import { CatalogService } from '../../core/services';
import { ProductGridComponent } from '../../shared/product-grid';
import { HomeHeroComponent } from './home-hero';
import { MoreToLoveComponent } from './more-to-love';
import { ProductSectionComponent } from './product-section';

const MAX_TILES = 8;
const FALLBACK_LIMIT = 15;

/** Sections shown when the admin hasn't configured the home page yet. */
const DEFAULT_SECTIONS: HomeSection[] = [
  {
    id: -1,
    type: 'product_grid',
    title_en: 'New arrivals',
    title_bn: null,
    config: { sort: 'newest', limit: FALLBACK_LIMIT },
  },
  {
    id: -2,
    type: 'product_carousel',
    title_en: 'Best sellers',
    title_bn: null,
    config: { sort: 'best_selling', limit: 12 },
  },
];

@Component({
  selector: 'sc-home-page',
  imports: [
    RouterLink,
    HomeHeroComponent,
    MoreToLoveComponent,
    ProductSectionComponent,
    ProductGridComponent,
    RecentlyViewedComponent,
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
            <a routerLink="/shop" class="btn mt-2 bg-white text-brand-600 hover:bg-brand-50"
              >Shop now</a
            >
          </section>
        }
      }

      @if (tiles().length) {
        <section class="mt-8" aria-labelledby="cat-heading">
          <h2 id="cat-heading" class="section-title text-center">Shop by category</h2>
          <div class="grid grid-cols-4 gap-3 sm:grid-cols-8">
            @for (c of tiles(); track c.id) {
              <a
                [routerLink]="['/category', c.slug]"
                class="group flex flex-col items-center gap-2 text-center"
              >
                <span
                  class="flex aspect-square w-full max-w-24 items-center justify-center overflow-hidden rounded-full border-2 border-brand-100 bg-brand-50 transition group-hover:border-brand-500"
                >
                  @if (c.image_url) {
                    <img
                      [src]="c.image_url"
                      [alt]="c.name_en"
                      class="h-full w-full object-cover"
                      loading="lazy"
                    />
                  } @else {
                    <span class="text-2xl font-bold text-brand-500">{{ c.name_en.charAt(0) }}</span>
                  }
                </span>
                <span
                  class="text-xs font-semibold leading-tight group-hover:text-brand-600 sm:text-sm"
                  >{{ c.name_en }}</span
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
  protected readonly tiles = computed(() => {
    const roots = this.tree();
    const featured = roots.filter((c) => c.is_featured);
    return (featured.length ? featured : roots).slice(0, MAX_TILES);
  });

  constructor() {
    inject(Seo).set(null);
    const ld = inject(StructuredData);
    const settings = inject(SettingsStore).settings;
    effect(() => {
      ld.set('website', websiteJsonLd(ld.origin));
      ld.set('organization', organizationJsonLd(ld.origin, Object.values(settings().social_links)));
    });
    inject(DestroyRef).onDestroy(() => {
      ld.set('website', null);
      ld.set('organization', null);
    });
  }
}
