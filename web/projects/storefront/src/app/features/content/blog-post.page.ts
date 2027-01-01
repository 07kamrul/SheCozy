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
      <article class="min-h-[80vh] bg-bs-blog-bg py-6 lg:py-8">
        @if (post.hasValue()) {
          @let p = post.value();
          <div class="container-sc max-w-4xl">
            <a
              routerLink="/blog"
              class="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-bs-cta hover:underline"
            >
              <sc-icon name="arrow-left" class="size-4" /> {{ 'blog.title' | t }}
            </a>
            <!-- .bs-w10-card: white rounded-16px card with 10:2 banner & 28px 800-weight H1 -->
            <div class="overflow-hidden rounded-[16px] border border-[#efe7ed] bg-white shadow-sm">
              @if (p.cover_url) {
                <img
                  [src]="p.cover_url"
                  [alt]="p.title"
                  class="aspect-[10/2] w-full object-cover"
                />
              }
              <div class="px-5 py-6 sm:px-[42px] sm:pb-[38px] sm:pt-[30px]">
                <div class="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span class="rounded-full bg-[#fde6f0] px-3 py-0.5 text-bs-cta">{{
                    'blog.title' | t
                  }}</span>
                  @if (p.published_at) {
                    <span class="text-[#777777]">{{ p.published_at | date: 'd MMMM y' }}</span>
                  }
                </div>
                <h1
                  class="mt-3 text-[21px] font-extrabold leading-snug text-ink wrap-break-word sm:text-[28px]"
                >
                  {{ p.title }}
                </h1>
                @if (p.excerpt) {
                  <p class="mt-2 text-sm text-[#666666]">{{ p.excerpt }}</p>
                }
                <!-- Angular sanitizes [innerHTML]; content is staff-authored and sanitized server-side too. -->
                <div
                  class="prose-sc mt-6 text-[16px] leading-[1.88]"
                  [innerHTML]="p.content_html"
                ></div>
                <div
                  class="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[#f8bbd0] bg-[#fff8fb] p-5"
                >
                  <p class="font-bold text-ink">{{ 'blog.shopText' | t }}</p>
                  <a
                    routerLink="/shop"
                    class="btn rounded-full bg-bs-cta px-6 text-white hover:bg-bs-hover"
                    >{{ 'header.shopAll' | t }}</a
                  >
                </div>
              </div>
            </div>
          </div>
        } @else {
          <div class="container-sc max-w-4xl">
            @if (post.error()) {
              <sc-error [message]="errorText()" (retry)="post.reload()" />
            } @else {
              <div class="skeleton h-48 rounded-[16px]"></div>
              <div class="skeleton mt-4 h-64 rounded-[16px]"></div>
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
