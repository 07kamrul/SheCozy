import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { PAGE_SIZE } from '../../core/admin.services';
import { QuestionsApi } from '../../core/engagement.services';
import { AdminQuestion } from '../../core/engagement.types';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';
import { QUESTION_TABS, QuestionTab, questionQuery, visibleQuestions } from './engagement.logic';

const ANSWER_MAX = 2000;
type QuestionStatus = 'pending' | 'published' | 'rejected';

@Component({
  selector: 'sca-questions-page',
  imports: [RouterLink, DatePipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Product Q&amp;A</h1>
      <div class="flex flex-wrap items-center gap-3">
        <label class="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            class="accent-brand-500"
            [checked]="unansweredOnly()"
            (change)="unansweredOnly.set($any($event.target).checked)"
          />
          Unanswered only
        </label>
        <div class="flex gap-1">
          @for (t of tabs; track t.value) {
            <button
              class="rounded-full px-3 py-1 text-sm"
              [class]="tab() === t.value ? 'bg-ink text-white' : 'bg-white border border-line'"
              (click)="tab.set(t.value)"
            >
              {{ t.label }}
            </button>
          }
        </div>
      </div>
    </div>
    <div class="space-y-3">
      @for (q of items(); track q.id) {
        <article class="card p-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p class="font-semibold">{{ q.question }}</p>
              <p class="text-xs text-muted">
                {{ q.author_name }} · {{ q.created_at | date: 'd MMM y, h:mm a' }} ·
                <a [routerLink]="['/products', q.product_id]" class="text-brand-600 hover:underline">{{
                  q.product_name ?? 'Product #' + q.product_id
                }}</a>
              </p>
            </div>
            <div class="flex items-center gap-2">
              @if (!q.answer) {
                <span class="badge bg-amber-100 text-amber-800">Unanswered</span>
              }
              <sca-status [value]="q.status === 'rejected' ? 'hidden' : q.status" />
            </div>
          </div>
          @if (q.answer && answerFor() !== q.id) {
            <p class="mt-2 whitespace-pre-line rounded bg-brand-50 p-2 text-sm">
              <b>Our answer:</b> {{ q.answer }}
            </p>
          }
          @if (canWrite()) {
            @if (answerFor() === q.id) {
              <div class="mt-2 space-y-2">
                <textarea
                  class="input min-h-20"
                  [attr.maxlength]="answerMax"
                  aria-label="Answer"
                  [value]="answerText()"
                  (input)="answerText.set($any($event.target).value)"
                ></textarea>
                <div class="flex flex-wrap gap-2">
                  <button
                    class="btn-primary py-1"
                    [disabled]="busy() || !answerText().trim()"
                    (click)="saveAnswer(q, true)"
                  >
                    Save &amp; publish
                  </button>
                  <button
                    class="btn-outline py-1"
                    [disabled]="busy() || !answerText().trim()"
                    (click)="saveAnswer(q, false)"
                  >
                    Save answer
                  </button>
                  <button class="btn-outline py-1" (click)="answerFor.set(null)">Cancel</button>
                </div>
              </div>
            } @else {
              <div class="mt-3 flex flex-wrap gap-2 text-sm">
                <button class="btn-outline py-1" (click)="startAnswer(q)">
                  {{ q.answer ? 'Edit answer' : 'Answer' }}
                </button>
                @if (q.status !== 'published') {
                  <button
                    class="btn-outline py-1"
                    [disabled]="busy() || !q.answer"
                    [title]="q.answer ? '' : 'Answer the question before publishing'"
                    (click)="setStatus(q, 'published')"
                  >
                    Publish
                  </button>
                }
                @if (q.status !== 'rejected') {
                  <button
                    class="btn-outline py-1 text-red-600"
                    [disabled]="busy()"
                    (click)="setStatus(q, 'rejected')"
                  >
                    Hide
                  </button>
                }
              </div>
            }
          }
        </article>
      } @empty {
        <p class="card p-8 text-center text-sm text-muted">
          {{ questions.isLoading() ? 'Loading…' : 'No questions here.' }}
        </p>
      }
    </div>
    @if (questions.error()) {
      <p class="field-error mt-2">
        Could not load questions.
        <button class="underline" (click)="questions.reload()">Retry</button>
      </p>
    }
    @if (questions.hasValue()) {
      <sc-pagination
        class="mt-4 block"
        [page]="page()"
        [total]="questions.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class QuestionsPage {
  private readonly api = inject(QuestionsApi);
  private readonly auth = inject(AdminAuth);
  private readonly runner = actionRunner();

  protected readonly tabs = QUESTION_TABS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly answerMax = ANSWER_MAX;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('reviews.moderate'));
  protected readonly tab = signal<QuestionTab>('pending');
  protected readonly unansweredOnly = signal(false);
  protected readonly page = linkedSignal(() => (this.tab(), this.unansweredOnly(), 1));
  protected readonly answerFor = signal<number | null>(null);
  protected readonly answerText = signal('');
  protected readonly questions = rxResource({
    params: () => questionQuery(this.tab(), this.page(), this.unansweredOnly()),
    stream: ({ params }) => this.api.list(params),
  });
  protected readonly items = computed(() =>
    visibleQuestions(this.questions.value()?.items ?? [], this.unansweredOnly()),
  );

  protected startAnswer(q: AdminQuestion): void {
    this.answerText.set(q.answer ?? '');
    this.answerFor.set(q.id);
  }

  protected async setStatus(q: AdminQuestion, status: QuestionStatus): Promise<void> {
    const label = status === 'rejected' ? 'hidden' : status;
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.moderate(q.id, { status })),
      `Question ${label}`,
    );
    if (ok) this.questions.reload();
  }

  protected async saveAnswer(q: AdminQuestion, publish: boolean): Promise<void> {
    const answer = this.answerText().trim();
    if (!answer) return;
    const body = publish ? { answer, status: 'published' as const } : { answer };
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.moderate(q.id, body)),
      publish ? 'Answer published' : 'Answer saved',
    );
    if (ok) {
      this.answerFor.set(null);
      this.questions.reload();
    }
  }
}
