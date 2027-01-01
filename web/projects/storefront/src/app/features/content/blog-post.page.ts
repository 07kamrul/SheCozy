import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage, isNotFound } from '../../core/api';
import { onceFromServer } from '../../core/page-data';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { SettingsStore } from '../../core/settings.store';
import { StructuredData, articleJsonLd, breadcrumbJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { ErrorStateComponent } from '../../shared/state-views';
import { NotFoundPage } from './not-found.page';

@Component({
  selector: 'sc-blog-post-page',
  imports: [DatePipe, ErrorStateComponent, IconComponent, NotFoundPage, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isMissing()) {
      <sc-not-found-page />
    } @else {
      <article>
        @if (post.hasValue()) {
          @let p = post.value();
          <div class="container-sc max-w-3xl py-6 lg:py-8">
            <a
              routerLink="/blog"
              class="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-brand-500 hover:underline"
            >
              <sc-icon name="arrow-left" class="size-4" /> {{ 'blog.title' | t }}
            </a>
            <p class="mt-4 text-xs font-bold text-brand-500">
              {{ p.published_at | date: 'd MMMM y' }}
            </p>
            <h1 class="page-title mt-1 wrap-break-word">{{ p.title }}</h1>
            @if (p.excerpt) {
              <p class="mt-2 text-muted">{{ p.excerpt }}</p>
            }
            @if (p.cover_url) {
              <img
                [src]="p.cover_url"
                [alt]="p.title"
                class="mt-6 aspect-video w-full rounded-xl border border-line object-cover"
              />
            }
            <!-- Angular sanitizes [innerHTML]; content is staff-authored and sanitized server-side too. -->
            <div class="prose-sc mt-6 text-base" [innerHTML]="p.content_html"></div>
            <div
              class="card-soft mt-8 flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6"
            >
              <p class="font-bold">{{ 'blog.shopText' | t }}</p>
              <a routerLink="/shop" class="btn-primary">{{ 'header.shopAll' | t }}</a>
            </div>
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
    const ld = inject(StructuredData);
    const brand = inject(SettingsStore).brand;
    effect(() => {
      if (!this.post.hasValue()) {
        ld.set('article', null);
        ld.set('breadcrumb', null);
        return;
      }
      const p = this.post.value();
      seo.set(p.seo_title || p.title, p.seo_description || p.excerpt, p.cover_url, {
        type: 'article',
        imageAlt: p.title,
        articleMeta: { publishedTime: p.published_at },
      });
      ld.set('article', articleJsonLd(ld.origin, p, brand()));
      ld.set(
        'breadcrumb',
        breadcrumbJsonLd(ld.origin, [
          { name: 'Home', path: '/' },
          { name: 'Blog', path: '/blog' },
          { name: p.title, path: `/blog/${p.slug}` },
        ]),
      );
    });
    inject(DestroyRef).onDestroy(() => {
      ld.set('article', null);
      ld.set('breadcrumb', null);
    });
  }
}
