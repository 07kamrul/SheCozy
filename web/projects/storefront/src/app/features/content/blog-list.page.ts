import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { BlogCategory } from '../../core/api.types';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { PaginationComponent } from '../../shared/pagination';
import { PLACEHOLDER_IMAGE } from '../../shared/product-card';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';

const PAGE_SIZE = 12;

@Component({
  selector: 'sc-blog-list-page',
  imports: [
    RouterLink,
    DatePipe,
    PaginationComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-8">
      <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="section-title mb-1">{{ 'blog.title' | t }}</h1>
          <p class="text-sm text-muted">Fit guides, fabric care and comfort tips.</p>
        </div>
        <form
          class="flex w-full max-w-xs gap-2"
          role="search"
          (submit)="search($event, searchBox.value)"
        >
          <input
            #searchBox
            type="search"
            class="input flex-1 text-sm"
            [placeholder]="'blog.searchPlaceholder' | t"
            [value]="searchDraft()"
            (input)="searchDraft.set(searchBox.value)"
          />
          <button type="submit" class="btn-primary px-4 py-2 text-xs">Search</button>
        </form>
      </div>

      <!-- Topic tabs (reference parity: All Topics, Life Style, Care & Hygiene, etc.) -->
      @if (categories().length) {
        <div class="mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Blog topics">
          <button
            type="button"
            role="tab"
            class="rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm"
            [class]="
              !activeCategory()
                ? 'bg-brand-500 text-white shadow-sm'
                : 'border border-line bg-white text-ink hover:border-brand-400'
            "
            [attr.aria-selected]="!activeCategory()"
            (click)="selectCategory(null)"
          >
            {{ 'blog.allTopics' | t }}
          </button>
          @for (cat of categories(); track cat.id) {
            <button
              type="button"
              role="tab"
              class="rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm"
              [class]="
                activeCategory() === cat.slug
                  ? 'bg-brand-500 text-white shadow-sm'
                  : 'border border-line bg-white text-ink hover:border-brand-400'
              "
              [attr.aria-selected]="activeCategory() === cat.slug"
              (click)="selectCategory(cat.slug)"
            >
              {{ cat.name }}
            </button>
          }
        </div>
      }

      @if (posts.error()) {
        <sc-error message="Could not load articles." (retry)="posts.reload()" />
      } @else if (!posts.hasValue()) {
        <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          @for (i of [1, 2, 3]; track i) {
            <div class="skeleton h-72"></div>
          }
        </div>
      } @else if (posts.value().items.length === 0) {
        <sc-empty
          icon="📝"
          title="No articles found"
          [text]="
            activeCategory() || activeQuery()
              ? 'Try another topic or search word.'
              : 'Check back soon for fit guides and tips.'
          "
        />
      } @else {
        <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          @for (p of posts.value().items; track p.id) {
            <a
              [routerLink]="['/blog', p.slug]"
              class="card group overflow-hidden transition hover:shadow-md"
            >
              <img
                [src]="p.cover_url || placeholder"
                [alt]="p.title"
                class="aspect-video w-full bg-brand-50 object-cover"
                loading="lazy"
              />
              <div class="p-4">
                @if (p.published_at) {
                  <p class="text-xs text-muted">{{ p.published_at | date: 'd MMM y' }}</p>
                }
                <h2 class="mt-1 line-clamp-2 font-bold group-hover:text-brand-600">
                  {{ p.title }}
                </h2>
                @if (p.excerpt) {
                  <p class="mt-1 line-clamp-3 text-sm text-gray-600">{{ p.excerpt }}</p>
                }
              </div>
            </a>
          }
        </div>
        <sc-pagination
          class="mt-8 block"
          [page]="currentPage()"
          [total]="posts.value().meta.total"
          [limit]="pageSize"
          (pageChange)="goTo($event)"
        />
      }
    </div>
  `,
})
export class BlogListPage {
  private readonly content = inject(ContentService);
  private readonly router = inject(Router);

  readonly page = input<string | undefined>();
  readonly category = input<string | undefined>();
  readonly q = input<string | undefined>();

  protected readonly pageSize = PAGE_SIZE;
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly searchDraft = signal('');
  protected readonly currentPage = computed(() => Math.max(1, Number(this.page()) || 1));
  protected readonly activeCategory = computed(() => this.category()?.trim() || null);
  protected readonly activeQuery = computed(() => this.q()?.trim() || null);

  protected readonly categories = toSignal(
    this.content.blogCategories().pipe(catchError(() => of([] as BlogCategory[]))),
    { initialValue: [] as BlogCategory[] },
  );

  protected readonly posts = rxResource({
    params: () => ({
      page: this.currentPage(),
      category: this.activeCategory(),
      q: this.activeQuery(),
    }),
    stream: ({ params }) => this.content.posts(params.page, params.category, params.q),
  });

  constructor() {
    inject(Seo).set('Blog', 'Bra fit guides, lingerie care and comfort tips from SheCozy.');
  }

  protected selectCategory(slug: string | null): void {
    void this.router.navigate([], {
      queryParams: { category: slug, page: null },
      queryParamsHandling: 'merge',
    });
  }

  protected search(event: Event, value: string): void {
    event.preventDefault();
    void this.router.navigate([], {
      queryParams: { q: value.trim() || null, page: null },
      queryParamsHandling: 'merge',
    });
  }

  protected goTo(page: number): void {
    void this.router.navigate([], {
      queryParams: { page: page > 1 ? page : null },
      queryParamsHandling: 'merge',
    });
  }
}
