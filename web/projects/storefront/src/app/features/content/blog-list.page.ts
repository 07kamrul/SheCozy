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
    <div class="min-h-[80vh] bg-bs-blog-bg pb-12 pt-6 lg:pt-8">
      <div class="container-sc">
        <!-- Topic pills + Pill Search Bar matching brashopbd.com /blog -->
        <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
          @if (categories().length) {
            <div
              class="no-scrollbar flex gap-2 overflow-x-auto sm:flex-wrap"
              role="group"
              [attr.aria-label]="'blog.topics' | t"
            >
              @for (topic of topics(); track topic.slug) {
                @let isOpen = activeCategory() === topic.slug;
                <button
                  type="button"
                  class="inline-flex h-9 shrink-0 items-center rounded-full border px-4 text-xs font-bold transition"
                  [class]="
                    isOpen
                      ? 'border-bs-cta bg-bs-cta text-white'
                      : 'border-[#efe7ed] bg-white text-[#444444] hover:border-bs-cta hover:text-bs-cta'
                  "
                  [attr.aria-pressed]="isOpen"
                  (click)="selectCategory(topic.slug)"
                >
                  {{ topic.name }}
                </button>
              }
            </div>
          } @else {
            <h1 class="text-2xl font-bold text-ink">{{ 'blog.title' | t }}</h1>
          }

          <form
            class="flex w-full max-w-xs gap-2"
            role="search"
            (submit)="search($event, searchBox.value)"
          >
            <input
              #searchBox
              type="search"
              class="input h-9 min-w-0 flex-1 rounded-full border-[#efe7ed] bg-white px-4 text-xs"
              [attr.aria-label]="'blog.searchPlaceholder' | t"
              [placeholder]="i18n.locale() === 'bn' ? 'আর্টিকেল খুঁজুন...' : 'Search articles...'"
              [value]="activeQuery() ?? ''"
            />
            <button
              type="submit"
              class="btn h-9 shrink-0 rounded-full bg-bs-cta px-4 text-xs text-white hover:bg-bs-hover"
            >
              {{ 'blog.search' | t }}
            </button>
          </form>
        </div>

        @if (posts.error()) {
          <sc-error [message]="'blog.failed' | t" (retry)="posts.reload()" />
        } @else if (!posts.hasValue()) {
          <div class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            @for (i of [1, 2, 3]; track i) {
              <div class="skeleton h-44 rounded-[12px]"></div>
            }
          </div>
        } @else if (posts.value().items.length === 0) {
          <sc-empty
            icon="book-open"
            [title]="'blog.none' | t"
            [text]="(activeCategory() || activeQuery() ? 'blog.noneMatch' : 'blog.noneYet') | t"
          />
        } @else {
          <!-- 3-Column Horizontal Cards (.bs-hz-card): 45% square image left + pink badge, date, title, excerpt, Read Article right -->
          <div class="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            @for (p of posts.value().items; track p.id) {
              <a
                [routerLink]="['/blog', p.slug]"
                class="group flex overflow-hidden rounded-[12px] border border-[#efe7ed] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-[3px] hover:border-[#f7c6dc] hover:shadow-md"
              >
                <div class="relative w-[45%] shrink-0 overflow-hidden bg-[#f8f9fa]">
                  <img
                    [src]="p.cover_url || placeholder"
                    [alt]="p.title"
                    class="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    loading="lazy"
                  />
                </div>
                <div class="flex min-w-0 flex-1 flex-col p-3.5 sm:p-4">
                  <div class="flex flex-wrap items-center gap-1.5">
                    @if (p.category_name) {
                      <span
                        class="rounded-full bg-[#fde6f0] px-2 py-0.5 text-[10px] font-bold text-bs-cta"
                        >{{ p.category_name }}</span
                      >
                    }
                    @if (p.published_at) {
                      <span class="text-[11px] text-[#777777]">
                        {{ p.published_at | date: 'd MMM y' }}
                      </span>
                    }
                  </div>
                  <h2
                    class="mt-1.5 line-clamp-2 font-sans text-[14px] font-bold leading-snug text-ink group-hover:text-bs-cta"
                  >
                    {{ p.title }}
                  </h2>
                  @if (p.excerpt) {
                    <p class="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-[#666666]">
                      {{ p.excerpt }}
                    </p>
                  }
                  <span
                    class="mt-auto inline-flex items-center gap-1 pt-2.5 text-[11.5px] font-bold text-bs-cta"
                    >{{ i18n.locale() === 'bn' ? 'বিস্তারিত পড়ুন' : 'Read Article' }}
                    <sc-icon name="arrow-right" class="size-3"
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
    </div>
  `,
})
export class BlogListPage {
  private readonly content = inject(ContentService);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18nStore);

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
