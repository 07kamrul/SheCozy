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
import { onceFromServer } from '../../core/page-data';
import { Seo } from '../../core/seo';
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
        <div class="container-sc max-w-5xl py-6 lg:py-8">
          <div class="rounded-[4px] border border-[#f0f0f3] bg-white p-5 shadow-sm sm:p-8">
            @if (slug() === 'about-us') {
              <header
                class="mb-6 grid items-center gap-6 rounded-[8px] border border-[#f8bbd0] bg-[#fff8fb] p-5 sm:grid-cols-2 sm:p-7"
              >
                <h1 class="text-3xl font-bold text-ink lg:text-4xl">
                  {{ i18n.pick(p.title_en, p.title_bn) }}
                </h1>
                <img
                  [src]="hero"
                  alt=""
                  class="aspect-4/3 w-full rounded-[6px] border border-[#f0f0f3] object-cover"
                />
              </header>
            } @else {
              <h1 class="mb-6 border-b border-[#eeeeee] pb-3 text-2xl font-bold text-ink">
                {{ i18n.pick(p.title_en, p.title_bn) }}
              </h1>
            }
            <div class="prose-sc text-[15px]" [innerHTML]="i18n.pick(p.content_en, p.content_bn)"></div>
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
      const { title_en, title_bn, seo_description } = this.page.value();
      const title = this.i18n.pick(title_en, title_bn);
      seo.set(title, seo_description);
      ld.set(
        'breadcrumb',
        breadcrumbJsonLd(ld.origin, [
          { name: 'Home', path: '/' },
          { name: title, path: `/page/${this.slug()}` },
        ]),
      );
    });
    inject(DestroyRef).onDestroy(() => ld.set('breadcrumb', null));
  }
}
