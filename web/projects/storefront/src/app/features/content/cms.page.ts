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

import { errorMessage, isNotFound } from '../../core/api';
import { BUILT_IN_HERO } from '../../core/brand';
import { I18nStore } from '../../core/i18n.store';
import { bothOf } from '../../core/i18n/message';
import { onceFromServer } from '../../core/page-data';
import { Seo } from '../../core/seo';
import { pageSeoDescription } from '../../core/seo-copy';
import { ContentService } from '../../core/services';
import { StructuredData, breadcrumbJsonLd } from '../../core/structured-data';
import { ErrorStateComponent } from '../../shared/state-views';
import { NotFoundPage } from './not-found.page';

/** About, contact, privacy, terms, shipping & return policy pages managed from the admin. */
@Component({
  selector: 'sc-cms-page',
  imports: [ErrorStateComponent, NotFoundPage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isMissing()) {
      <sc-not-found-page />
    } @else if (page.error()) {
      <div class="container-sc py-8">
        <sc-error [message]="errorText()" (retry)="page.reload()" />
      </div>
    } @else if (page.hasValue()) {
      <article>
        @let p = page.value();
        <div class="container-sc max-w-4xl py-8 lg:py-12">
          <div class="rounded-3xl border border-line/65 bg-white p-6 shadow-md sm:p-10">
            @if (slug() === 'about-us') {
              <header
                class="mb-8 grid items-center gap-6 rounded-2xl border border-line/60 bg-linear-to-br from-brand-100/80 to-champagne-soft/50 p-6 sm:grid-cols-2 sm:p-8"
              >
                <h1 class="page-title">
                  {{ i18n.pick(p.title_en, p.title_bn) }}
                </h1>
                <img
                  [src]="hero"
                  alt=""
                  class="aspect-4/3 w-full rounded-2xl border border-line/50 object-cover shadow-sm"
                />
              </header>
            } @else {
              <h1 class="page-title mb-7 border-b border-line/60 pb-4">
                {{ i18n.pick(p.title_en, p.title_bn) }}
              </h1>
            }
            <div class="prose-sc text-[15.5px]" [innerHTML]="i18n.pick(p.content_en, p.content_bn)"></div>
          </div>
        </div>
      </article>
    } @else {
      <div class="container-sc max-w-3xl py-8">
        <div class="skeleton h-10 w-1/2"></div>
        <div class="skeleton mt-4 h-64"></div>
      </div>
    }
  `,
})
export class CmsPageComponent {
  private readonly content = inject(ContentService);
  protected readonly i18n = inject(I18nStore);
  protected readonly hero = BUILT_IN_HERO;
  readonly slug = input.required<string>();
  protected readonly page = rxResource({
    id: onceFromServer('page'),
    params: () => this.slug(),
    stream: ({ params }) => this.content.page(params),
  });
  protected readonly isMissing = computed(() => isNotFound(this.page.error()));
  protected readonly errorText = computed(() => errorMessage(this.page.error()));

  constructor() {
    const seo = inject(Seo);
    const ld = inject(StructuredData);
    effect(() => {
      if (!this.page.hasValue()) {
        ld.set('breadcrumb', null);
        return;
      }
      const page = this.page.value();
      seo.set(bothOf(page.title_en, page.title_bn), pageSeoDescription(page));
      const crumb = { name: page.title_en, path: `/page/${this.slug()}` };
      ld.set('breadcrumb', breadcrumbJsonLd(ld.origin, [crumb]));
    });
    inject(DestroyRef).onDestroy(() => ld.set('breadcrumb', null));
  }
}
