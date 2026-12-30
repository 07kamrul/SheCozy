import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage, isNotFound } from '../../core/api';
import { onceFromServer } from '../../core/page-data';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { PageHeadComponent } from '../../shared/page-head';
import { ErrorStateComponent } from '../../shared/state-views';
import { NotFoundPage } from './not-found.page';

@Component({
  selector: 'sc-blog-post-page',
  imports: [
    DatePipe,
    ErrorStateComponent,
    IconComponent,
    NotFoundPage,
    PageHeadComponent,
    RouterLink,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isMissing()) {
      <sc-not-found-page />
    } @else {
      <article>
        @if (post.hasValue()) {
          @let p = post.value();
          <sc-page-head
            narrow
            [title]="p.title"
            [trail]="[{ name: 'blog.title' | t, link: '/blog' }]"
            [text]="p.published_at | date: 'd MMMM y'"
          />
          <div class="container-sc max-w-3xl pt-9 sm:pt-14">
            @if (p.cover_url) {
              <img
                [src]="p.cover_url"
                [alt]="p.title"
                class="mb-8 aspect-video w-full rounded-2xl object-cover"
              />
            }
            <!-- Angular sanitizes [innerHTML]; content is staff-authored and sanitized server-side too. -->
            <div class="prose-sc text-base" [innerHTML]="p.content_html"></div>
            <a routerLink="/blog" class="btn-outline mt-8">
              <sc-icon name="arrow-left" class="size-4" /> {{ 'blog.all' | t }}
            </a>
          </div>
        } @else {
          <div class="container-sc max-w-3xl py-8">
            @if (post.error()) {
              <sc-error [message]="errorText()" (retry)="post.reload()" />
            } @else {
              <div class="skeleton h-10 w-3/4"></div>
              <div class="skeleton mt-4 h-64"></div>
            }
          </div>
        }
      </article>
    }
  `,
})
export class BlogPostPage {
  private readonly content = inject(ContentService);
  readonly slug = input.required<string>();
  protected readonly post = rxResource({
    id: onceFromServer('post'),
    params: () => this.slug(),
    stream: ({ params }) => this.content.post(params),
  });
  protected readonly isMissing = computed(() => isNotFound(this.post.error()));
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
