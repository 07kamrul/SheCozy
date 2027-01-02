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
import { StructuredData, breadcrumbJsonLd, faqJsonLd } from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { ErrorStateComponent } from '../../shared/state-views';
import { faqsIn } from './faq-groups';

@Component({
  selector: 'sc-faq-page',
  imports: [ErrorStateComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-4xl py-8 lg:py-12">
      <div class="rounded-3xl border border-line/65 bg-white p-6 shadow-md sm:p-10">
        <div class="mb-7 border-b border-line/60 pb-5">
          <h1 class="page-title">{{ 'faq.title' | t }}</h1>
          <p class="mt-2 text-sm leading-relaxed text-muted">{{ 'faq.about' | t }}</p>
        </div>
        @if (faqs.error()) {
          <sc-error [message]="'faq.failed' | t" (retry)="faqs.reload()" />
        } @else if (!faqs.hasValue()) {
          <div class="space-y-3">
            @for (i of [1, 2, 3, 4]; track i) {
              <div class="skeleton h-16 rounded-2xl"></div>
            }
          </div>
        } @else {
          @for (group of groups(); track group.group) {
            <section class="mb-8 last:mb-0">
              <h2 class="mb-4 font-serif text-xl font-semibold text-brand-500 first-letter:uppercase">
                {{ group.group }}
              </h2>
              <div class="space-y-3">
                @for (item of group.items; track item.id) {
                  <details
                    class="group rounded-2xl border border-line/60 bg-brand-50/45 px-5 py-4 transition open:border-brand-300 open:bg-white open:shadow-sm"
                  >
                    <summary
                      class="-my-4 flex list-none items-center justify-between gap-4 py-4 text-[15px] font-semibold text-plum"
                    >
                      <span>{{ item.question }}</span>
                      <span
                        class="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-brand-500 shadow-xs transition group-open:rotate-45"
                        aria-hidden="true"
                        >+</span
                      >
                    </summary>
                    <div
                      class="prose-sc mt-3 border-t border-line/45 pt-3 text-sm text-muted"
                      [innerHTML]="item.answer"
                    ></div>
                  </details>
                }
              </div>
            </section>
          } @empty {
            <p class="text-muted">{{ 'faq.empty' | t }}</p>
          }
        }
        <div
          class="mt-9 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line/60 bg-brand-100/70 p-5 sm:p-6"
        >
          <h2 class="font-serif text-lg font-semibold text-plum">{{ 'faq.more' | t }}</h2>
          <a routerLink="/contact" class="btn-primary px-6">{{ 'faq.contact' | t }}</a>
        </div>
      </div>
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
    const title = { en: 'FAQ', bn: 'সাধারণ প্রশ্ন' };
    inject(Seo).set(title, {
      en: 'Answers about sizing, delivery, cash on delivery, discreet packaging and returns at {store}.',
      bn: '{store}-এ সাইজ, ডেলিভারি, ক্যাশ অন ডেলিভারি, গোপনীয় প্যাকেজিং ও রিটার্ন নিয়ে প্রশ্নের উত্তর।',
    });
    const ld = inject(StructuredData);
    ld.set('breadcrumb', breadcrumbJsonLd(ld.origin, [{ name: title.en, path: '/faq' }]));
    effect(() => {
      const groups = this.faqs.hasValue() ? this.faqs.value() : [];
      ld.set('faq', groups.length ? faqJsonLd(groups) : null);
    });
    inject(DestroyRef).onDestroy(() => {
      ld.set('faq', null);
      ld.set('breadcrumb', null);
    });
  }
}
