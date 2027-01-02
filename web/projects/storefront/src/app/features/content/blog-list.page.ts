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
import { I18nStore, messageOf } from '../../core/i18n.store';
import { Message } from '../../core/i18n/message';
import { LocalDatePipe } from '../../core/local-date';
import { PageData, onceFromServer } from '../../core/page-data';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { StructuredData, breadcrumbJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { PaginationComponent } from '../../shared/pagination';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { topicName } from './blog-topics';

const PAGE_SIZE = 12;
const TITLE = messageOf('header.blog');

@Component({
  selector: 'sc-blog-list-page',
  imports: [
    RouterLink,
    IconComponent,
    LocalDatePipe,
    PaginationComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="min-h-[80vh] bg-cream pb-14 pt-8 lg:pt-12">
      <div class="container-sc">
        <!-- Editorial Journal Header -->
        <div class="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-line/60 pb-5">
          <div>
            <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-400">
              {{ journal | t }}
            </p>
            <h1 class="page-title mt-1">{{ 'blog.title' | t }}</h1>
          </div>

          <form
            class="flex w-full max-w-xs gap-2"
            role="search"
            (submit)="search($event, searchBox.value)"
          >
            <input
              #searchBox
              type="search"
              class="input h-10 min-w-0 flex-1 rounded-full bg-white px-4 text-xs"
              [attr.aria-label]="'blog.searchPlaceholder' | t"
              [placeholder]="'blog.searchPlaceholder' | t"
              [value]="activeQuery() ?? ''"
            />
            <button type="submit" class="btn-primary h-10 shrink-0 px-5 text-xs">
              {{ 'blog.search' | t }}
            </button>
          </form>
        </div>

        @if (categories().length) {
          <div
            class="no-scrollbar mb-7 flex gap-2 overflow-x-auto sm:flex-wrap"
            role="group"
            [attr.aria-label]="'blog.topics' | t"
          >
            @for (topic of topics(); track topic.slug) {
              @let isOpen = activeCategory() === topic.slug;
              <button
                type="button"
                class="inline-flex h-9 shrink-0 items-center rounded-full border px-4 text-xs font-semibold transition"
                [class]="
                  isOpen
                    ? 'border-brand-500 bg-brand-500 text-white shadow-sm'
                    : 'border-line/70 bg-white text-plum hover:border-brand-300 hover:bg-brand-50 hover:text-brand-500'
                "
                [attr.aria-pressed]="isOpen"
                (click)="selectCategory(topic.slug)"
              >
                {{ topic.name | t }}
              </button>
            }
          </div>
        }

        @if (posts.error()) {
          <sc-error [message]="'blog.failed' | t" (retry)="posts.reload()" />
        } @else if (!posts.hasValue()) {
          <div class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            @for (i of [1, 2, 3]; track i) {
              <div class="skeleton h-52 rounded-2xl"></div>
            }
          </div>
        } @else if (posts.value().items.length === 0) {
          <sc-empty
            icon="book-open"
            [title]="'blog.none' | t"
            [text]="(activeCategory() || activeQuery() ? 'blog.noneMatch' : 'blog.noneYet') | t"
          />
        } @else {
          <!-- Editorial Journal Cards -->
          <div class="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            @for (p of posts.value().items; track p.id) {
              @let title = i18n.pick(p.title, p.title_bn);
              <a
                [routerLink]="['/blog', p.slug]"
                class="group flex overflow-hidden rounded-2xl border border-line/60 bg-white shadow-sm transition duration-300 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg"
              >
                <div class="relative w-[44%] shrink-0 overflow-hidden bg-brand-50">
                  <img
                    [src]="p.cover_url || placeholder"
                    [alt]="title"
                    class="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    loading="lazy"
                  />
                </div>
                <div class="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    @if (p.category_name) {
                      <span
                        class="rounded-full bg-brand-100 px-2.5 py-0.5 text-[10px] font-semibold text-brand-500"
                        >{{ topicName(p.category_name) | t }}</span
                      >
                    }
                    @if (p.published_at) {
                      <span class="text-[11px] text-muted">
                        {{ p.published_at | localDate }}
                      </span>
                    }
                  </div>
                  <h2
                    class="mt-2 line-clamp-2 font-serif text-base font-semibold leading-snug text-plum transition-colors group-hover:text-brand-500"
                  >
                    {{ title }}
                  </h2>
                  @if (i18n.pick(p.excerpt ?? '', p.excerpt_bn); as excerpt) {
                    <p class="mt-2 line-clamp-2 text-xs leading-relaxed text-muted">
                      {{ excerpt }}
                    </p>
                  }
                  <span
                    class="mt-auto inline-flex items-center gap-1 pt-3 text-xs font-semibold text-brand-500"
                    >{{ i18n.locale() === 'bn' ? 'বিস্তারিত পড়ুন' : 'Read Article' }}
                    <sc-icon name="arrow-right" class="size-3.5 transition-transform group-hover:translate-x-0.5"
                  /></span>
                </div>
              </a>
            }
          </div>
          <sc-pagination
            class="mt-10 block"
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

  protected readonly journal: Message = { en: 'The {store} Journal', bn: '{store} জার্নাল' };
  protected readonly topicName = topicName;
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
    { slug: null, name: messageOf('blog.allTopics') },
    ...this.categories().map(({ slug, name }) => ({ slug, name: topicName(name) })),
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
    inject(Seo).set(TITLE, {
      en: 'Bra fit guides, lingerie care and comfort tips from {store}.',
      bn: '{store}-এর ব্রার সাইজ গাইড, অন্তর্বাসের যত্ন ও আরামের টিপস।',
    });
    const ld = inject(StructuredData);
    ld.set('breadcrumb', breadcrumbJsonLd(ld.origin, [{ name: TITLE.en, path: '/blog' }]));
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
