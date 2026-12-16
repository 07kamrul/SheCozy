import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { ProductQuestion } from '../../core/api.types';
import { AuthStore } from '../../core/auth.store';
import { CatalogService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { NAME_MAX, QUESTION_MAX, validateQuestion } from './question-rules';

const PAGE_SIZE = 5;

/** S1: published questions & answers plus an "Ask a question" form (moderated). */
@Component({
  selector: 'sc-product-qa',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mt-8 max-w-3xl" aria-labelledby="qa-heading">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 id="qa-heading" class="section-title mb-0">Questions &amp; answers</h2>
        @if (!formOpen()) {
          <button class="btn-outline px-3 py-1.5" (click)="formOpen.set(true)">
            Ask a question
          </button>
        }
      </div>

      @if (submitted()) {
        <p class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700" role="status">
          Thanks! Your question was submitted for review. We'll publish it with an answer soon.
        </p>
      }

      @if (formOpen()) {
        <form class="mb-6 space-y-3 rounded-lg border border-line p-4" (submit)="submit($event)">
          @if (!auth.isLoggedIn()) {
            <div>
              <label class="label" for="qa-name">Your name</label>
              <input
                id="qa-name"
                class="input"
                autocomplete="name"
                [maxLength]="nameMax"
                [value]="name()"
                (input)="name.set($any($event.target).value)"
              />
            </div>
          }
          <div>
            <label class="label" for="qa-question">Your question</label>
            <textarea
              id="qa-question"
              class="input min-h-24"
              [maxLength]="questionMax"
              [value]="question()"
              (input)="question.set($any($event.target).value)"
              [attr.aria-invalid]="!!formError()"
              aria-describedby="qa-error"
            ></textarea>
            @if (formError()) {
              <p id="qa-error" class="field-error" role="alert">{{ formError() }}</p>
            }
          </div>
          <div class="flex gap-2">
            <button class="btn-primary" type="submit" [disabled]="sending()">
              {{ sending() ? 'Sending…' : 'Submit question' }}
            </button>
            <button class="btn border border-line" type="button" (click)="formOpen.set(false)">
              Cancel
            </button>
          </div>
        </form>
      }

      @if (first.isLoading()) {
        <div class="skeleton h-16"></div>
      } @else if (first.error()) {
        <p class="text-sm text-muted">
          Could not load questions.
          <button class="font-semibold text-brand-600 underline" (click)="first.reload()">Retry</button>
        </p>
      } @else {
        <ul class="divide-y divide-line">
          @for (q of items(); track q.id) {
            <li class="py-3 text-sm">
              <p><b class="text-brand-600">Q:</b> {{ q.question }}</p>
              <p class="mt-0.5 text-xs text-muted">
                {{ q.author_name }}
                @if (q.created_at) {
                  · {{ q.created_at | date: 'mediumDate' }}
                }
              </p>
              @if (q.answer) {
                <p class="mt-2 rounded bg-brand-50 p-2"><b>A:</b> {{ q.answer }}</p>
              }
            </li>
          } @empty {
            <li class="py-3 text-sm text-muted">No questions yet. Be the first to ask!</li>
          }
        </ul>
        @if (canShowMore()) {
          <button
            class="mt-2 text-sm font-semibold text-brand-600 hover:underline disabled:opacity-50"
            [disabled]="loadingMore()"
            (click)="showMore()"
          >
            {{ loadingMore() ? 'Loading…' : 'Show more questions' }}
          </button>
        }
      }
    </section>
  `,
})
export class ProductQaComponent {
  readonly slug = input.required<string>();

  private readonly catalog = inject(CatalogService);
  private readonly toasts = inject(Toasts);
  protected readonly auth = inject(AuthStore);
  protected readonly questionMax = QUESTION_MAX;
  protected readonly nameMax = NAME_MAX;

  protected readonly first = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.catalog.questions(params, 1, PAGE_SIZE),
  });
  /** Later pages; reset whenever the product changes. */
  private readonly more = linkedSignal<string, readonly ProductQuestion[]>({
    source: this.slug,
    computation: () => [],
  });
  private readonly page = linkedSignal({ source: this.slug, computation: () => 1 });
  protected readonly loadingMore = signal(false);

  protected readonly items = computed(() =>
    this.first.hasValue() ? [...this.first.value().items, ...this.more()] : [],
  );
  protected readonly canShowMore = computed(
    () => this.first.hasValue() && this.items().length < this.first.value().meta.total,
  );

  protected readonly formOpen = signal(false);
  protected readonly question = signal('');
  protected readonly name = signal('');
  protected readonly formError = signal<string | null>(null);
  protected readonly sending = signal(false);
  protected readonly submitted = signal(false);

  protected async showMore(): Promise<void> {
    const next = this.page() + 1;
    this.loadingMore.set(true);
    try {
      const res = await firstValueFrom(this.catalog.questions(this.slug(), next, PAGE_SIZE));
      this.more.update((list) => [...list, ...res.items]);
      this.page.set(next);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.loadingMore.set(false);
    }
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    const isGuest = !this.auth.isLoggedIn();
    const error = validateQuestion({ question: this.question(), name: this.name() }, isGuest);
    this.formError.set(error);
    if (error) return;
    this.sending.set(true);
    try {
      await firstValueFrom(
        this.catalog.askQuestion(this.slug(), {
          question: this.question().trim(),
          guest_name: isGuest ? this.name().trim() : null,
        }),
      );
      this.question.set('');
      this.formOpen.set(false);
      this.submitted.set(true);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.sending.set(false);
    }
  }
}
