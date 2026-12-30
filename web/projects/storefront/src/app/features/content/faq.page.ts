import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { StructuredData, faqJsonLd } from '../../core/structured-data';
import { ErrorStateComponent } from '../../shared/state-views';

@Component({
  selector: 'sc-faq-page',
  imports: [RouterLink, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-3xl py-8">
      <h1 class="section-title">Frequently asked questions</h1>
      @if (faqs.error()) {
        <sc-error message="Could not load FAQs." (retry)="faqs.reload()" />
      } @else if (!faqs.hasValue()) {
        <div class="space-y-3">
          @for (i of [1, 2, 3, 4]; track i) {
            <div class="skeleton h-12"></div>
          }
        </div>
      } @else {
        @for (group of faqs.value(); track group.group) {
          <section class="mb-6">
            <h2 class="mb-2 text-lg font-bold capitalize">{{ group.group }}</h2>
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
          <p class="text-muted">No FAQs yet.</p>
        }
      }
      <p class="mt-8 rounded-lg bg-brand-50 p-4 text-sm">
        Still have questions?
        <a routerLink="/page/contact-us" class="font-semibold text-brand-600 underline"
          >Contact us</a
        >
        — we will get back to you as soon as we can.
      </p>
    </div>
  `,
})
export class FaqPage {
  private readonly content = inject(ContentService);
  protected readonly faqs = rxResource({ stream: () => this.content.faqs() });

  constructor() {
    inject(Seo).set(
      'FAQ',
      'Answers about sizing, delivery, cash on delivery, discreet packaging and returns at {store}.',
    );
    const ld = inject(StructuredData);
    effect(() => ld.set('faq', this.faqs.hasValue() ? faqJsonLd(this.faqs.value()) : null));
    inject(DestroyRef).onDestroy(() => ld.set('faq', null));
  }
}
