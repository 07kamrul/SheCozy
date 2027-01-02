import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { errorMessage, isNotFound } from '../../core/api';
import { Category, CategoryNode, Paged, ProductCard } from '../../core/api.types';
import { categoriesNearby, categoryPath } from '../../core/category-tree';
import { NumPipe, TakaPipe } from '../../core/format';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { MessageKey } from '../../core/i18n/en';
import { Message, bothOf } from '../../core/i18n/message';
import { onceFromServer } from '../../core/page-data';
import { searchWords } from '../../core/popular-searches';
import { Seo } from '../../core/seo';
import { categorySeoDescription, categorySeoTitle } from '../../core/seo-copy';
import { CatalogService, ProductQuery, SortKey } from '../../core/services';
import { StructuredData, breadcrumbJsonLd, itemListJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { CategoryArchComponent } from '../../shared/category-arch';
import { IconComponent } from '../../shared/icon';
import { PageHeadComponent } from '../../shared/page-head';
import { PaginationComponent } from '../../shared/pagination';
import { ProductGridComponent } from '../../shared/product-grid';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { NotFoundPage } from '../content/not-found.page';
import { FilterChip, filterChips } from './filter-chips';
import { FiltersDialogComponent } from './filters-dialog';
import { FilterSelection, FiltersPanelComponent, activeFilters } from './filters-panel';

const PAGE_SIZE = 12;
const SORT_KEYS: readonly SortKey[] = [
  'newest',
  'oldest',
  'price_asc',
  'price_desc',
  'best_selling',
  'rating',
];
const NO_FILTERS = {
  size: null,
  color: null,
  brand: null,
  price_min: null,
  price_max: null,
  in_stock: null,
  page: null,
} as const;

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
    TakaPipe,
    CategoryArchComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FiltersDialogComponent,
    FiltersPanelComponent,
    IconComponent,
    NotFoundPage,
    NumPipe,
    PageHeadComponent,
    PaginationComponent,
    ProductGridComponent,
    RouterLink,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog.page.html',
})
export class CatalogPage {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly seo = inject(Seo);
  protected readonly i18n = inject(I18nStore);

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

  protected readonly sortKeys = SORT_KEYS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly filtersOpen = signal(false);

  protected readonly sortKey = computed<SortKey>(
    () => SORT_KEYS.find((key) => key === this.sort()) ?? 'newest',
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
  protected readonly filterCount = computed(() => activeFilters(this.selection()));
  protected readonly chips = computed(() => filterChips(this.selection(), this.facets()));
  /** The chip that was just taken off, until the page shows it gone. */
  private readonly removedChip = signal<string | null>(null);

  private readonly tree = toSignal(
    this.catalog.categoryTree().pipe(catchError(() => of([] as CategoryNode[]))),
    { initialValue: [] as CategoryNode[] },
  );
  protected readonly category = rxResource({
    id: onceFromServer('category'),
    params: () => (this.mode() === 'category' ? this.slug() : undefined),
    stream: ({ params: slug }) => this.catalog.category(slug),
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
    id: onceFromServer('results'),
    params: () => this.query(),
    stream: ({ params }) => this.catalog.products(params),
  });
  /** Which list is open, whatever its filters, order and page are. */
  private readonly listKey = computed(() =>
    JSON.stringify([this.mode(), this.slug(), this.q(), this.tag()]),
  );
  /**
   * Stays while the next answer is on its way, so that the filters and the count don't disappear. Another
   * category or search starts without them.
   */
  private readonly lastAnswer = linkedSignal<
    { list: string; answer: Paged<ProductCard[]> | null },
    Paged<ProductCard[]> | null
  >({
    source: () => ({
      list: this.listKey(),
      answer: this.results.hasValue() ? this.results.value() : null,
    }),
    computation: ({ list, answer }, before) =>
      answer ?? (before?.source.list === list ? before.value : null),
  });

  protected readonly products = computed(() =>
    this.results.hasValue() ? this.results.value().items : [],
  );
  protected readonly total = computed(() => this.lastAnswer()?.meta.total ?? 0);
  protected readonly facets = computed(() => this.lastAnswer()?.meta.facets ?? null);
  protected readonly errorText = computed(() => errorMessage(this.results.error()));
  protected readonly isMissing = computed(() => isNotFound(this.category.error()));
  protected readonly countText = computed(() => {
    const count = this.results.error() ? 0 : this.total();
    return count ? this.i18n.t(count === 1 ? 'catalog.one' : 'catalog.many', { count }) : null;
  });
  protected readonly emptyText = computed<{ title: MessageKey; text: MessageKey }>(() => {
    if (this.filterCount()) return { title: 'catalog.none', text: 'catalog.noneFilter' };
    return this.mode() === 'search'
      ? { title: 'catalog.none', text: 'catalog.noneSearch' }
      : { title: 'catalog.noneYet', text: 'catalog.noneYetText' };
  });

  /** From the top category to the open one. The menu knows most of them before the answer is there. */
  private readonly path = computed<readonly Category[]>(() => {
    if (this.mode() !== 'category') return [];
    const inMenu = categoryPath(this.tree(), this.slug() ?? '');
    if (inMenu.length || !this.category.hasValue()) return inMenu;
    const { breadcrumb, category } = this.category.value();
    return [...breadcrumb.filter((c) => c.slug !== category.slug), category];
  });
  protected readonly open = computed(() => this.path().at(-1) ?? null);
  protected readonly trail = computed(() =>
    this.path()
      .slice(0, -1)
      .map((c) => ({ name: this.name(c), link: ['/category', c.slug] })),
  );
  protected readonly nearby = computed<readonly Category[]>(() => {
    if (this.mode() === 'search') return [];
    return this.mode() === 'all' ? this.tree() : categoriesNearby(this.tree(), this.slug() ?? '');
  });
  private readonly listName = computed<Message>(() => {
    const category = this.open();
    if (category) return bothOf(category.name_en, category.name_bn);
    return messageOf(this.tag() === 'new' ? 'catalog.new' : 'catalog.all');
  });
  protected readonly heading = computed(() => {
    if (this.mode() !== 'search') return this.i18n.t(this.listName());
    const query = this.q()?.trim();
    if (!query) return this.i18n.t('catalog.search');
    const { en, bn } = searchWords(query);
    return this.i18n.t('catalog.results', { words: this.i18n.pick(en, bn) });
  });

  constructor() {
    // Its button is gone with it: the keyboard goes on from the next chip, not from the top.
    afterRenderEffect(() => {
      const removed = this.removedChip();
      if (!removed || this.chips().some(({ id }) => id === removed)) return;
      this.removedChip.set(null);
      this.host.nativeElement.querySelector<HTMLElement>('button.chip, h2[tabindex]')?.focus();
    });
    const ld = inject(StructuredData);
    effect(() => {
      const c = this.open();
      const noindex = this.mode() === 'search' || this.filterCount() > 0;
      const description = c ? categorySeoDescription(c) : null;
      this.seo.set(c ? categorySeoTitle(c) : this.heading(), description, null, {
        ...(noindex ? { robots: 'noindex, follow' } : {}),
      });
    });
    effect(() => {
      const path = this.path();
      const crumbs = path.map((c) => ({ name: c.name_en, path: `/category/${c.slug}` }));
      ld.set('category', path.length ? breadcrumbJsonLd(ld.origin, crumbs) : null);
    });
    effect(() => {
      const items = this.products();
      if (this.mode() === 'search' || !items.length) {
        ld.set('itemlist', null);
        return;
      }
      ld.set(
        'itemlist',
        itemListJsonLd(
          ld.origin,
          this.listName().en,
          items.map((p) => ({ name: p.name_en, path: `/product/${p.slug}` })),
        ),
      );
    });
    inject(DestroyRef).onDestroy(() => {
      ld.set('category', null);
      ld.set('itemlist', null);
    });
  }

  protected name(category: Category): string {
    return this.i18n.pick(category.name_en, category.name_bn);
  }

  protected removeChip(chip: FilterChip): void {
    this.removedChip.set(chip.id);
    this.applyFilters(chip.without);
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
    this.navigate(NO_FILTERS);
  }

  protected readonly allCategories = computed(() => this.tree());
  protected readonly activeBrand = computed(() => this.selection().brand[0] ?? '');

  protected setBrand(slug: string): void {
    this.navigate({ brand: slug || null, page: null });
  }

  protected sortLabel(key: SortKey): string {
    if (key === 'oldest') return this.i18n.pick('Oldest', 'পুরোনো আগে');
    return this.i18n.t(`sort.${key}` as MessageKey);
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
