import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage, isNotFound } from '../../core/api';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { bothOf } from '../../core/i18n/message';
import { LocalDatePipe } from '../../core/local-date';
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
  imports: [ErrorStateComponent, IconComponent, LocalDatePipe, NotFoundPage, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isMissing()) {
      <sc-not-found-page />
    } @else {
      <article class="min-h-[80vh] bg-cream py-8 lg:py-12">
        @if (post.hasValue()) {
          @let p = post.value();
          @let title = i18n.pick(p.title, p.title_bn);
          <div class="container-sc max-w-4xl">
            <a
              routerLink="/blog"
              class="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-500 hover:underline underline-offset-4"
            >
              <sc-icon name="arrow-left" class="size-4" /> {{ 'blog.title' | t }}
            </a>
            <div class="overflow-hidden rounded-3xl border border-line/65 bg-white shadow-md">
              @if (p.cover_url) {
                <img
                  [src]="p.cover_url"
                  [alt]="title"
                  class="aspect-[16/6] w-full object-cover"
                />
              }
              <div class="px-6 py-7 sm:px-11 sm:pb-11 sm:pt-9">
                <div class="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
                  <span class="rounded-full bg-brand-100 px-3 py-0.5 text-brand-500">{{
                    'blog.title' | t
                  }}</span>
                  @if (p.published_at) {
                    <span class="text-muted">{{ p.published_at | localDate: 'long' }}</span>
                  }
                </div>
                <h1
                  class="mt-4 font-serif text-2xl font-semibold leading-snug text-plum wrap-break-word sm:text-4xl"
                >
                  {{ title }}
                </h1>
                @if (i18n.pick(p.excerpt ?? '', p.excerpt_bn); as excerpt) {
                  <p class="mt-3 text-base leading-relaxed text-muted">{{ excerpt }}</p>
                }
                <!-- Angular sanitizes [innerHTML]; content is staff-authored and sanitized server-side too. -->
                <div
                  class="prose-sc mt-7 text-[16px] leading-[1.88]"
                  [innerHTML]="i18n.pick(p.content_html, p.content_html_bn)"
                ></div>
                <div
                  class="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line/60 bg-brand-100/70 p-6"
                >
                  <p class="font-serif text-lg font-semibold text-plum">{{ 'blog.shopText' | t }}</p>
                  <a routerLink="/shop" class="btn-primary px-7">{{ 'header.shopAll' | t }}</a>
                </div>
              </div>
            </div>
          </div>
        } @else {
          <div class="container-sc max-w-4xl">
            @if (post.error()) {
              <sc-error [message]="errorText()" (retry)="post.reload()" />
            } @else {
              <div class="skeleton h-48 rounded-3xl"></div>
              <div class="skeleton mt-4 h-64 rounded-3xl"></div>
            }
          </div>
        }
      </article>
    }
  `,
})
export class BlogPostPage {
  private readonly content = inject(ContentService);
  protected readonly i18n = inject(I18nStore);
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
      const description = p.seo_description || p.excerpt;
      seo.set(
        bothOf(p.seo_title || p.title, p.title_bn),
        description && bothOf(description, p.excerpt_bn),
        p.cover_url,
        {
          type: 'article',
          imageAlt: bothOf(p.title, p.title_bn),
          articleMeta: { publishedTime: p.published_at },
        },
      );
      ld.set('article', articleJsonLd(ld.origin, p, brand()));
      ld.set(
        'breadcrumb',
        breadcrumbJsonLd(ld.origin, [
          { name: messageOf('header.blog').en, path: '/blog' },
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
