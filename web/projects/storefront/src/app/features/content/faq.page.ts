import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { I18nStore } from '../../core/i18n.store';
import { onceFromServer } from '../../core/page-data';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { StructuredData, faqJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { PageHeadComponent } from '../../shared/page-head';
import { ErrorStateComponent } from '../../shared/state-views';
import { faqsIn } from './faq-groups';

@Component({
  selector: 'sc-faq-page',
  imports: [ErrorStateComponent, IconComponent, PageHeadComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sc-page-head narrow [title]="'faq.title' | t" />
    <div class="container-sc max-w-3xl pt-9 sm:pt-14">
      @if (faqs.error()) {
        <sc-error [message]="'faq.failed' | t" (retry)="faqs.reload()" />
      } @else if (!faqs.hasValue()) {
        <div class="space-y-3">
          @for (i of [1, 2, 3, 4]; track i) {
            <div class="skeleton h-12"></div>
          }
        </div>
      } @else {
        @for (group of groups(); track group.group) {
          <section class="mb-8">
            <h2 class="mb-3 text-xl first-letter:uppercase sm:text-2xl">{{ group.group }}</h2>
            <div class="card divide-y divide-line">
              @for (item of group.items; track item.id) {
                <details class="group px-4 sm:px-5">
                  <summary
                    class="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold hover:text-brand-600 [&::-webkit-details-marker]:hidden"
                  >
                    {{ item.question_en }}
                    <sc-icon
                      name="plus"
                      class="size-5 shrink-0 text-brand-400 transition-transform group-open:rotate-45"
                    />
                  </summary>
                  <div class="prose-sc pb-2" [innerHTML]="item.answer_en"></div>
                </details>
              }
            </div>
          </section>
        } @empty {
          <p class="text-muted">{{ 'faq.empty' | t }}</p>
        }
      }
      <p class="mt-8 rounded-2xl bg-brand-50 p-5 text-[15px]">
        {{ 'faq.more' | t }}
        <a routerLink="/contact" class="font-semibold text-brand-600 underline">{{
          'faq.contact' | t
        }}</a>
      </p>
    </div>
  `,
})
export class FaqPage {
  private readonly content = inject(ContentService);
  private readonly i18n = inject(I18nStore);
  protected readonly faqs = rxResource({
    id: onceFromServer('faqs'),
    stream: () => this.content.faqs(),
  });
  protected readonly groups = computed(() =>
    this.faqs.hasValue() ? faqsIn(this.faqs.value(), this.i18n) : [],
  );

  constructor() {
    inject(Seo).set(
      'FAQ',
      'Answers about sizing, delivery, cash on delivery, discreet packaging and returns at {store}.',
    );
    const ld = inject(StructuredData);
    effect(() => ld.set('faq', this.groups().length ? faqJsonLd(this.groups()) : null));
    inject(DestroyRef).onDestroy(() => ld.set('faq', null));
  }
}
