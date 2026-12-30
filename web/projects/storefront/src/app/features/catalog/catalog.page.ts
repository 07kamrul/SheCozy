import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { of } from 'rxjs';

import { errorMessage } from '../../core/api';
import { Seo } from '../../core/seo';
import { StructuredData, breadcrumbJsonLd } from '../../core/structured-data';
import { CatalogService, ProductQuery, SortKey } from '../../core/services';
import { PaginationComponent } from '../../shared/pagination';
import { ProductGridComponent } from '../../shared/product-grid';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { FilterSelection, FiltersPanelComponent } from './filters-panel';

const PAGE_SIZE = 24;
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'best_selling', label: 'Best selling' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'rating', label: 'Top rated' },
];

const csv = (v: string | undefined): string[] => (v ? v.split(',').filter(Boolean) : []);
const num = (v: string | undefined): number | null =>
  v && !Number.isNaN(Number(v)) ? Number(v) : null;

/**
 * Listing for /category/:slug, /search?q= and /shop. All filter state lives in the URL
 * (bound to inputs via withComponentInputBinding) so pages are shareable and SSR-friendly.
 */
@Component({
  selector: 'sc-catalog-page',
  imports: [
    RouterLink,
    ProductGridComponent,
    PaginationComponent,
    FiltersPanelComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-4 sm:py-6">
      <nav class="mb-3 text-xs text-muted" aria-label="Breadcrumb">
        <a routerLink="/" class="hover:text-brand-600">Home</a>
        @for (b of breadcrumb(); track b.slug) {
          <span class="mx-1">/</span
          ><a [routerLink]="['/category', b.slug]" class="hover:text-brand-600">{{ b.name_en }}</a>
        }
        <span class="mx-1">/</span><span class="text-ink">{{ heading() }}</span>
      </nav>

      <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold sm:text-2xl">{{ heading() }}</h1>
          @if (results.hasValue()) {
            <p class="text-sm text-muted">{{ total() }} products</p>
          }
        </div>
        <div class="flex items-center gap-2">
          <button class="btn-outline px-3 py-2 lg:hidden" (click)="filtersOpen.set(true)">
            ⚙ Filters
          </button>
          <label class="sr-only" for="sort">Sort by</label>
          <select
            id="sort"
            class="input w-auto py-2"
            [value]="sortKey()"
            (change)="setSort($any($event.target).value)"
          >
            @for (o of sortOptions; track o.value) {
              <option [value]="o.value">{{ o.label }}</option>
            }
          </select>
        </div>
      </div>

      @if (subcategories().length) {
        <div class="-mx-3 mb-5 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          @for (c of subcategories(); track c.id) {
            <a
              [routerLink]="['/category', c.slug]"
              class="shrink-0 rounded-full border border-brand-200 bg-brand-50 px-4 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-100"
              >{{ c.name_en }}</a
            >
          }
        </div>
      }

      <div class="flex gap-6">
        <aside class="hidden w-60 shrink-0 lg:block">
          <sc-filters-panel
            [facets]="facets()"
            [selection]="selection()"
            (changed)="applyFilters($event)"
            (clear)="clearFilters()"
          />
        </aside>

        <div class="min-w-0 flex-1">
          @if (results.error()) {
            <sc-error [message]="errorText()" (retry)="results.reload()" />
          } @else if (results.hasValue() && total() === 0) {
            <sc-empty
              icon="search"
              title="No products found"
              [text]="
                mode() === 'search'
                  ? 'Try a different word, or browse our categories.'
                  : 'Try removing some filters.'
              "
              ctaLink="/shop"
              ctaLabel="Browse all products"
            />
          } @else {
            <sc-product-grid
              [products]="products()"
              [loading]="results.isLoading()"
              [dense]="false"
              [priorityCount]="4"
            />
            <sc-pagination
              [page]="currentPage()"
              [total]="total()"
              [limit]="pageSize"
              (pageChange)="goToPage($event)"
            />
          }
        </div>
      </div>
    </div>

    @if (filtersOpen()) {
      <div
        class="fixed inset-0 z-50 lg:hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Filters"
      >
        <div class="absolute inset-0 bg-black/40" (click)="filtersOpen.set(false)"></div>
        <aside
          class="absolute inset-y-0 right-0 flex w-80 max-w-[88vw] flex-col bg-white shadow-xl"
        >
          <div class="flex items-center justify-between border-b border-line p-4">
            <h2 class="font-bold">Filters</h2>
            <button
              class="text-2xl leading-none"
              aria-label="Close filters"
              (click)="filtersOpen.set(false)"
            >
              ×
            </button>
          </div>
          <div class="flex-1 overflow-y-auto p-4">
            <sc-filters-panel
              [facets]="facets()"
              [selection]="selection()"
              (changed)="applyFilters($event)"
              (clear)="clearFilters()"
            />
          </div>
          <div class="border-t border-line p-4">
            <button class="btn-primary w-full" (click)="filtersOpen.set(false)">
              Show {{ total() }} products
            </button>
          </div>
        </aside>
      </div>
    }
  `,
})
export class CatalogPage {
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly seo = inject(Seo);

  // Route inputs (path params, query params, route data).
  readonly mode = input<'category' | 'search' | 'all'>('all');
  readonly slug = input<string>();
  readonly q = input<string>();
  readonly sort = input<string>();
  readonly page = input<string>();
  readonly size = input<string>();
  readonly color = input<string>();
  readonly brand = input<string>();
  readonly tag = input<string>();
  readonly price_min = input<string>();
  readonly price_max = input<string>();
  readonly in_stock = input<string>();

  protected readonly sortOptions = SORT_OPTIONS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly filtersOpen = signal(false);

  protected readonly sortKey = computed<SortKey>(() =>
    SORT_OPTIONS.some((o) => o.value === this.sort()) ? (this.sort() as SortKey) : 'newest',
  );
  protected readonly currentPage = computed(() => Math.max(1, num(this.page()) ?? 1));
  protected readonly selection = computed<FilterSelection>(() => ({
    size: csv(this.size()),
    color: csv(this.color()),
    brand: csv(this.brand()),
    price_min: num(this.price_min()),
    price_max: num(this.price_max()),
    in_stock: this.in_stock() === 'true',
  }));

  protected readonly category = rxResource({
    params: () => (this.mode() === 'category' ? this.slug() : undefined),
    stream: ({ params: slug }) => (slug ? this.catalog.category(slug) : of(null)),
  });

  private readonly query = computed<ProductQuery>(() => {
    const s = this.selection();
    return {
      category: this.mode() === 'category' ? (this.slug() ?? null) : null,
      q: this.mode() === 'search' ? (this.q() ?? '').trim() || null : null,
      tag: this.tag() ?? null,
      size: s.size,
      color: s.color,
      brand: s.brand,
      price_min: s.price_min,
      price_max: s.price_max,
      in_stock: s.in_stock || null,
      sort: this.sortKey(),
      page: this.currentPage(),
      limit: PAGE_SIZE,
    };
  });

  protected readonly results = rxResource({
    params: () => this.query(),
    stream: ({ params }) => this.catalog.products(params),
  });

  protected readonly products = computed(() =>
    this.results.hasValue() ? this.results.value().items : [],
  );
  protected readonly total = computed(() =>
    this.results.hasValue() ? this.results.value().meta.total : 0,
  );
  protected readonly facets = computed(() =>
    this.results.hasValue() ? this.results.value().meta.facets : null,
  );
  protected readonly errorText = computed(() => errorMessage(this.results.error()));
  protected readonly breadcrumb = computed(
    () => this.category.value()?.breadcrumb.filter((b) => b.slug !== this.slug()) ?? [],
  );
  protected readonly subcategories = computed(() => this.category.value()?.children ?? []);
  protected readonly heading = computed(() => {
    if (this.mode() === 'search') return this.q() ? `Results for “${this.q()}”` : 'Search';
    if (this.mode() === 'category') return this.category.value()?.category.name_en ?? 'Category';
    return this.tag() === 'new' ? 'New arrivals' : 'All products';
  });

  constructor() {
    const ld = inject(StructuredData);
    effect(() => {
      const cat = this.category.value()?.category;
      this.seo.set(cat?.seo_title || this.heading(), cat?.seo_description ?? cat?.description);
    });
    effect(() => {
      const detail = this.mode() === 'category' ? this.category.value() : undefined;
      if (!detail) return ld.set('category', null);
      const trail = [...detail.breadcrumb.filter((b) => b.slug !== detail.category.slug), detail.category];
      ld.set(
        'category',
        breadcrumbJsonLd(ld.origin, [
          { name: 'Home', path: '/' },
          ...trail.map((c) => ({ name: c.name_en, path: `/category/${c.slug}` })),
        ]),
      );
    });
    inject(DestroyRef).onDestroy(() => ld.set('category', null));
  }

  protected applyFilters(next: FilterSelection): void {
    this.navigate({
      size: next.size.join(',') || null,
      color: next.color.join(',') || null,
      brand: next.brand.join(',') || null,
      price_min: next.price_min,
      price_max: next.price_max,
      in_stock: next.in_stock ? 'true' : null,
      page: null,
    });
  }

  protected clearFilters(): void {
    this.navigate({
      size: null,
      color: null,
      brand: null,
      price_min: null,
      price_max: null,
      in_stock: null,
      page: null,
    });
  }

  protected setSort(value: string): void {
    this.navigate({ sort: value === 'newest' ? null : value, page: null });
  }

  protected goToPage(n: number): void {
    this.navigate({ page: n > 1 ? n : null });
  }

  private navigate(queryParams: Record<string, string | number | null>): void {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge' });
  }
}
