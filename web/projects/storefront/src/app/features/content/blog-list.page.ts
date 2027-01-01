import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
} from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { BlogCategory } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { PageData, onceFromServer } from '../../core/page-data';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { StructuredData, breadcrumbJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { PaginationComponent } from '../../shared/pagination';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';

const PAGE_SIZE = 12;

@Component({
  selector: 'sc-blog-list-page',
  imports: [
    RouterLink,
    DatePipe,
    IconComponent,
    PaginationComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc flex flex-wrap items-end justify-between gap-4 pt-6 lg:pt-8">
      <div>
        <h1 class="page-title">{{ 'blog.title' | t }}</h1>
        <p class="mt-1 text-muted">{{ 'blog.about' | t }}</p>
      </div>
      <form
        class="flex w-full max-w-md gap-2"
        role="search"
        (submit)="search($event, searchBox.value)"
      >
        <input
          #searchBox
          type="search"
          class="input min-w-0 flex-1 rounded-full"
          [attr.aria-label]="'blog.searchPlaceholder' | t"
          [placeholder]="'blog.searchPlaceholder' | t"
          [value]="activeQuery() ?? ''"
        />
        <button type="submit" class="btn-primary shrink-0">{{ 'blog.search' | t }}</button>
      </form>
    </div>
    <div class="container-sc pt-6">
      @if (categories().length) {
        <div
          class="no-scrollbar -mx-4 mb-7 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
          role="group"
          [attr.aria-label]="'blog.topics' | t"
        >
          @for (topic of topics(); track topic.slug) {
            @let isOpen = activeCategory() === topic.slug;
            <button
              type="button"
              class="chip"
              [class]="isOpen ? 'border-brand-500 bg-brand-500 text-white hover:text-white' : ''"
              [attr.aria-pressed]="isOpen"
              (click)="selectCategory(topic.slug)"
            >
              {{ topic.name }}
            </button>
          }
        </div>
      }

      @if (posts.error()) {
        <sc-error [message]="'blog.failed' | t" (retry)="posts.reload()" />
      } @else if (!posts.hasValue()) {
        <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (i of [1, 2, 3]; track i) {
            <div class="skeleton h-96 rounded-card"></div>
          }
        </div>
      } @else if (posts.value().items.length === 0) {
        <sc-empty
          icon="book-open"
          [title]="'blog.none' | t"
          [text]="(activeCategory() || activeQuery() ? 'blog.noneMatch' : 'blog.noneYet') | t"
        />
      } @else {
        <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (p of posts.value().items; track p.id) {
            <a
              [routerLink]="['/blog', p.slug]"
              class="card group flex flex-col overflow-hidden transition hover:shadow-md"
            >
              <img
                [src]="p.cover_url || placeholder"
                [alt]="p.title"
                class="aspect-video w-full bg-brand-50 object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                loading="lazy"
              />
              <div class="relative flex flex-1 flex-col bg-white p-5 sm:p-6">
                @if (p.published_at) {
                  <p class="text-xs font-bold text-brand-500">
                    {{ p.published_at | date: 'd MMM y' }}
                  </p>
                }
                <h2
                  class="mt-1 line-clamp-2 font-sans text-xl leading-snug font-bold group-hover:text-brand-600"
                >
                  {{ p.title }}
                </h2>
                @if (p.excerpt) {
                  <p class="mt-2 line-clamp-3 text-sm text-muted">{{ p.excerpt }}</p>
                }
                <span
                  class="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-bold text-brand-500"
                  >{{ 'blog.read' | t }} <sc-icon name="arrow-right" class="size-3.5"
                /></span>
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
  private readonly i18n = inject(I18nStore);

  readonly page = input<string | undefined>();
  readonly category = input<string | undefined>();
  readonly q = input<string | undefined>();

  protected readonly pageSize = PAGE_SIZE;
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly currentPage = computed(() => Math.max(1, Number(this.page()) || 1));
  protected readonly activeCategory = computed(() => this.category()?.trim() || null);
  protected readonly activeQuery = computed(() => this.q()?.trim() || null);

  protected readonly categories = toSignal(
    inject(PageData)
      .handOver('blog-topics', this.content.blogCategories())
      .pipe(catchError(() => of([] as BlogCategory[]))),
    { initialValue: [] as BlogCategory[] },
  );
  protected readonly topics = computed(() => [
    { slug: null, name: this.i18n.t('blog.allTopics') },
    ...this.categories(),
  ]);

  protected readonly posts = rxResource({
    id: onceFromServer('posts'),
    params: () => ({
      page: this.currentPage(),
      category: this.activeCategory(),
      q: this.activeQuery(),
    }),
    stream: ({ params }) => this.content.posts(params.page, params.category, params.q),
  });

  constructor() {
    inject(Seo).set('Blog', 'Bra fit guides, lingerie care and comfort tips from {store}.');
    const ld = inject(StructuredData);
    ld.set(
      'breadcrumb',
      breadcrumbJsonLd(ld.origin, [
        { name: 'Home', path: '/' },
        { name: 'Blog', path: '/blog' },
      ]),
    );
    inject(DestroyRef).onDestroy(() => ld.set('breadcrumb', null));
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
