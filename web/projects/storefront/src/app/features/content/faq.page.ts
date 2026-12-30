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
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { StructuredData, faqJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { ErrorStateComponent } from '../../shared/state-views';
import { faqsIn } from './faq-groups';

@Component({
  selector: 'sc-faq-page',
  imports: [RouterLink, ErrorStateComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-3xl py-8">
      <h1 class="section-title">{{ 'faq.title' | t }}</h1>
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
          <section class="mb-6">
            <h2 class="mb-2 text-lg font-bold first-letter:uppercase">{{ group.group }}</h2>
            <div class="divide-y divide-line rounded-lg border border-line bg-white">
              @for (item of group.items; track item.id) {
                <details class="group p-4">
                  <summary
                    class="flex cursor-pointer list-none items-center justify-between font-semibold"
                  >
                    {{ item.question_en }}
                    <span
                      class="ml-3 text-brand-500 transition group-open:rotate-45"
                      aria-hidden="true"
                      >+</span
                    >
                  </summary>
                  <div class="prose-sc mt-2 text-sm" [innerHTML]="item.answer_en"></div>
                </details>
              }
            </div>
          </section>
        } @empty {
          <p class="text-muted">{{ 'faq.empty' | t }}</p>
        }
      }
      <p class="mt-8 rounded-lg bg-brand-50 p-4 text-sm">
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
  protected readonly faqs = rxResource({ stream: () => this.content.faqs() });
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
