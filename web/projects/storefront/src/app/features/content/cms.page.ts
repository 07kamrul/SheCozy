import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { ApiFailure, errorMessage } from '../../core/api';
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
        <h1 class="section-title">{{ page.value().title_en }}</h1>
        <div class="prose-sc" [innerHTML]="page.value().content_en"></div>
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
      if (this.page.hasValue())
        seo.set(this.page.value().title_en, this.page.value().seo_description);
    });
  }
}
