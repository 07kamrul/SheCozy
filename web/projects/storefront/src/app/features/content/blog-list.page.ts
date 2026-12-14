import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';

import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { PaginationComponent } from '../../shared/pagination';
import { PLACEHOLDER_IMAGE } from '../../shared/product-card';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';

const PAGE_SIZE = 12;

@Component({
  selector: 'sc-blog-list-page',
  imports: [RouterLink, DatePipe, PaginationComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-8">
      <h1 class="section-title">SheCozy Journal</h1>
      <p class="-mt-2 mb-6 text-muted">Fit guides, fabric care and comfort tips.</p>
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
          title="No articles yet"
          text="Check back soon for fit guides and tips."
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
  protected readonly pageSize = PAGE_SIZE;
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly currentPage = computed(() => Math.max(1, Number(this.page()) || 1));
  protected readonly posts = rxResource({
    params: () => this.currentPage(),
    stream: ({ params }) => this.content.posts(params),
  });

  constructor() {
    inject(Seo).set('Blog', 'Bra fit guides, lingerie care and comfort tips from SheCozy.');
  }

  protected goTo(page: number): void {
    void this.router.navigate([], {
      queryParams: { page: page > 1 ? page : null },
      queryParamsHandling: 'merge',
    });
  }
}
