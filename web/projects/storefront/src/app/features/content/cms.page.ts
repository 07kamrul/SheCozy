import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { ApiFailure, errorMessage } from '../../core/api';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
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
      <article class="container-sc max-w-3xl py-8">
        @let p = page.value();
        <h1 class="section-title">{{ i18n.pick(p.title_en, p.title_bn) }}</h1>
        <div class="prose-sc" [innerHTML]="i18n.pick(p.content_en, p.content_bn)"></div>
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
  readonly slug = input.required<string>();
  protected readonly page = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.content.page(params),
  });
  protected readonly isMissing = computed(() => {
    const err = this.page.error();
    return err instanceof ApiFailure && err.status === 404;
  });
  protected readonly errorText = computed(() => errorMessage(this.page.error()));

  constructor() {
    const seo = inject(Seo);
    effect(() => {
      if (!this.page.hasValue()) return;
      const { title_en, title_bn, seo_description } = this.page.value();
      seo.set(this.i18n.pick(title_en, title_bn), seo_description);
    });
  }
}
