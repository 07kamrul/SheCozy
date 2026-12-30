import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, shareReplay, switchMap } from 'rxjs';

import { CategoryNode, HomePayload, HomeSection } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { PageData } from '../../core/page-data';
import { Seo } from '../../core/seo';
import { CatalogService } from '../../core/services';
import { SettingsStore } from '../../core/settings.store';
import { StructuredData, organizationJsonLd, websiteJsonLd } from '../../core/structured-data';
import { ProductGridComponent } from '../../shared/product-grid';
import { RecentlyViewedComponent } from '../../shared/recently-viewed';
import { ComingSoonComponent } from './coming-soon';
import { buildTopCategoryTiles } from './home-helpers';
import { HomeHeroComponent } from './home-hero';
import { DEFAULT_SECTIONS, showsProducts } from './home-sections';
import { MomentTilesComponent } from './moment-tiles';
import { MoreToLoveComponent } from './more-to-love';
import { ProductSectionComponent } from './product-section';
import { SectionProducts } from './section-products';
import { SizeHelpComponent } from './size-help';
import { StyleTilesComponent } from './style-tiles';

const NOTHING_SET_UP: HomePayload = { banners: [], sections: [] };

const sectionsOf = (home: HomePayload): readonly HomeSection[] =>
  home.sections.length ? home.sections : DEFAULT_SECTIONS;

/** Banner or welcome, then the sections in the order an admin gave them under Homepage sections. */
@Component({
  selector: 'sc-home-page',
  imports: [
    AsyncPipe,
    ComingSoonComponent,
    HomeHeroComponent,
    MomentTilesComponent,
    MoreToLoveComponent,
    ProductGridComponent,
    ProductSectionComponent,
    RecentlyViewedComponent,
    SizeHelpComponent,
    StyleTilesComponent,
  ],
  providers: [SectionProducts],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (home(); as page) {
      <sc-home-hero
        [banners]="page.banners"
        [sideBanners]="page.side_banners ?? []"
        [photos]="(showcase$ | async)?.items ?? null"
      />
    } @else {
      <div class="skeleton h-[26rem] rounded-none"></div>
    }

    @if (hasNothingOnSale()) {
      <sc-coming-soon />
    }
    @if (home() && !hasStyleSection() && styles().length) {
      <sc-style-tiles [title]="i18n.t('home.shopByStyle')" [categories]="styles()" />
    }

    @for (s of sections(); track s.id) {
      @switch (s.type) {
        @case ('banner_slider') {}
        @case ('category_tiles') {
          @if (s.config.tiles) {
            <sc-moment-tiles [title]="titleOf(s)" [saved]="s.config.tiles" [categories]="tree()" />
          } @else if (styles().length) {
            <sc-style-tiles [title]="titleOf(s)" [categories]="styles()" />
          }
        }
        @case ('more_to_love') {
          @defer (on viewport; hydrate on viewport) {
            <sc-more-to-love [section]="s" [page]="products.first(s) | async" />
          } @placeholder {
            <sc-product-grid class="container-sc mt-24 block" [loading]="true" />
          }
        }
        @default {
          @defer (on viewport; hydrate on viewport) {
            <sc-product-section [section]="s" [page]="products.first(s) | async" />
          } @placeholder {
            <sc-product-grid class="container-sc mt-24 block" [loading]="true" [expected]="5" />
          }
        }
      }
    }

    <sc-size-help />
    <div class="container-sc"><sc-recently-viewed /></div>
  `,
})
export class HomePage {
  private readonly catalog = inject(CatalogService);
  private readonly pageData = inject(PageData);
  protected readonly products = inject(SectionProducts);
  protected readonly i18n = inject(I18nStore);

  private readonly home$ = this.catalog.home().pipe(
    catchError(() => of(NOTHING_SET_UP)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );
  /** The first list of products on the page. The welcome at the top shows some of their photos. */
  protected readonly showcase$ = this.home$.pipe(
    map((home) => sectionsOf(home).find(showsProducts) ?? DEFAULT_SECTIONS[0]),
    switchMap((section) => this.products.first(section)),
  );
  protected readonly home = toSignal(this.home$);
  protected readonly hasNothingOnSale = toSignal(
    this.showcase$.pipe(
      switchMap((page) =>
        page.items.length
          ? of(false)
          : this.pageData.handOver('any-product', this.catalog.products({ limit: 1 })).pipe(
              map((any) => !any.items.length),
              catchError(() => of(false)),
            ),
      ),
    ),
    { initialValue: false },
  );
  protected readonly tree = toSignal(
    this.catalog.categoryTree().pipe(catchError(() => of([] as CategoryNode[]))),
    { initialValue: [] as CategoryNode[] },
  );

  protected readonly sections = computed(() => {
    const home = this.home();
    return home ? sectionsOf(home) : [];
  });
  protected readonly styles = computed(() => buildTopCategoryTiles(this.tree()));
  protected readonly hasStyleSection = computed(() =>
    this.sections().some((s) => s.type === 'category_tiles' && !s.config.tiles),
  );

  constructor() {
    // Known at once only on a page that came from the server.
    if (this.home()) this.products.keep(this.sections());
    inject(Seo).set(null);
    const ld = inject(StructuredData);
    const { settings, brand } = inject(SettingsStore);
    effect(() => {
      ld.set('website', websiteJsonLd(ld.origin, brand()));
      ld.set(
        'organization',
        organizationJsonLd(ld.origin, Object.values(settings().social_links), brand()),
      );
    });
    inject(DestroyRef).onDestroy(() => {
      ld.set('website', null);
      ld.set('organization', null);
    });
  }

  protected titleOf(section: HomeSection): string {
    return this.i18n.pick(section.title_en ?? '', section.title_bn);
  }
}
