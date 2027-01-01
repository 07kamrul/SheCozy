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
    <div class="container-sc max-w-5xl py-6 lg:py-8">
      <div class="rounded-[4px] border border-[#f0f0f3] bg-white p-5 shadow-sm sm:p-8">
        <h1 class="mb-2 border-b border-[#eeeeee] pb-3 text-2xl font-bold text-ink">
          {{ 'faq.title' | t }}
        </h1>
        <p class="mb-6 text-sm text-muted">{{ 'faq.about' | t }}</p>
        @if (faqs.error()) {
          <sc-error [message]="'faq.failed' | t" (retry)="faqs.reload()" />
        } @else if (!faqs.hasValue()) {
          <div class="space-y-3">
            @for (i of [1, 2, 3, 4]; track i) {
              <div class="skeleton h-16 rounded-[4px]"></div>
            }
          </div>
        } @else {
          @for (group of groups(); track group.group) {
            <section class="mb-7 last:mb-0">
              <h2 class="mb-3 text-lg font-bold text-bs-pink first-letter:uppercase">
                {{ group.group }}
              </h2>
              <div class="space-y-4">
                @for (item of group.items; track item.id) {
                  <div class="border-b border-[#f0f1f6] pb-4 last:border-b-0">
                    <h3 class="text-[15px] font-bold text-ink">{{ item.question_en }}</h3>
                    <div class="prose-sc mt-1.5 text-sm text-[#444444]" [innerHTML]="item.answer_en"></div>
                  </div>
                }
              </div>
            </section>
          } @empty {
            <p class="text-muted">{{ 'faq.empty' | t }}</p>
          }
        }
        <div
          class="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-[#f8bbd0] bg-[#fff8fb] p-4 sm:p-5"
        >
          <h2 class="text-base font-bold text-ink">{{ 'faq.more' | t }}</h2>
          <a routerLink="/contact" class="btn rounded-[4px] bg-bs-pink text-white hover:bg-bs-hover">{{
            'faq.contact' | t
          }}</a>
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
    inject(Seo).set(
      'FAQ',
      'Answers about sizing, delivery, cash on delivery, discreet packaging and returns at {store}.',
    );
    const ld = inject(StructuredData);
    ld.set(
      'breadcrumb',
      breadcrumbJsonLd(ld.origin, [
        { name: 'Home', path: '/' },
        { name: 'FAQ', path: '/faq' },
      ]),
    );
    effect(() => ld.set('faq', this.groups().length ? faqJsonLd(this.groups()) : null));
    inject(DestroyRef).onDestroy(() => {
      ld.set('faq', null);
      ld.set('breadcrumb', null);
    });
  }
}
