import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage } from '../../core/api';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { ErrorStateComponent } from '../../shared/state-views';

@Component({
  selector: 'sc-blog-post-page',
  imports: [RouterLink, DatePipe, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="container-sc max-w-3xl py-8">
      <a routerLink="/blog" class="text-sm font-semibold text-muted hover:text-brand-600"
        >← All articles</a
      >
      @if (post.error()) {
        <sc-error class="mt-4 block" [message]="errorText()" (retry)="post.reload()" />
      } @else if (post.hasValue()) {
        @let p = post.value();
        <h1 class="mt-3 text-3xl font-bold leading-tight">{{ p.title }}</h1>
        @if (p.published_at) {
          <p class="mt-2 text-sm text-muted">{{ p.published_at | date: 'd MMMM y' }}</p>
        }
        @if (p.cover_url) {
          <img
            [src]="p.cover_url"
            [alt]="p.title"
            class="mt-5 aspect-video w-full rounded-lg object-cover"
          />
        }
        <!-- Angular sanitizes [innerHTML]; content is staff-authored and sanitized server-side too. -->
        <div class="prose-sc mt-6" [innerHTML]="p.content_html"></div>
      } @else {
        <div class="skeleton mt-4 h-10 w-3/4"></div>
        <div class="skeleton mt-4 h-64"></div>
      }
    </article>
  `,
})
export class BlogPostPage {
  private readonly content = inject(ContentService);
  readonly slug = input.required<string>();
  protected readonly post = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.content.post(params),
  });
  protected readonly errorText = computed(() => errorMessage(this.post.error()));

  constructor() {
    const seo = inject(Seo);
    effect(() => {
      if (!this.post.hasValue()) return;
      const p = this.post.value();
      seo.set(p.seo_title || p.title, p.seo_description || p.excerpt, p.cover_url);
    });
  }
}
