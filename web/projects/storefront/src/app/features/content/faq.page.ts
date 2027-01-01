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
import { IconComponent } from '../../shared/icon';
import { ErrorStateComponent } from '../../shared/state-views';
import { faqsIn } from './faq-groups';

@Component({
  selector: 'sc-faq-page',
  imports: [ErrorStateComponent, IconComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-[52rem] py-6 lg:py-8">
      <h1 class="page-title">{{ 'faq.title' | t }}</h1>
      <p class="mt-1 mb-8 text-muted">{{ 'faq.about' | t }}</p>
      @if (faqs.error()) {
        <sc-error [message]="'faq.failed' | t" (retry)="faqs.reload()" />
      } @else if (!faqs.hasValue()) {
        <div class="space-y-3">
          @for (i of [1, 2, 3, 4]; track i) {
            <div class="skeleton h-16 rounded-card"></div>
          }
        </div>
      } @else {
        @for (group of groups(); track group.group) {
          <section class="mb-8">
            <h2 class="mb-3 text-2xl first-letter:uppercase">{{ group.group }}</h2>
            <div class="space-y-3">
              @for (item of group.items; track item.id) {
                <details class="group rounded-card border border-line bg-brand-50 px-4 sm:px-5">
                  <summary
                    class="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 text-base font-bold hover:text-brand-600 [&::-webkit-details-marker]:hidden"
                  >
                    {{ item.question_en }}
                    <sc-icon
                      name="chevron-down"
                      class="size-5 shrink-0 text-brand-500 transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <div class="prose-sc pb-2 text-sm" [innerHTML]="item.answer_en"></div>
                </details>
              }
            </div>
          </section>
        } @empty {
          <p class="text-muted">{{ 'faq.empty' | t }}</p>
        }
      }
      <div class="card-soft mt-8 flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <h2 class="card-title text-base">{{ 'faq.more' | t }}</h2>
        <a routerLink="/contact" class="btn-primary">{{ 'faq.contact' | t }}</a>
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
