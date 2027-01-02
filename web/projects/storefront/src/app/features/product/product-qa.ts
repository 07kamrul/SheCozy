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
import { Message } from '../../core/i18n/message';
import { LocalDatePipe } from '../../core/local-date';
import { onceFromServer } from '../../core/page-data';
import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { authorName } from './author-name';
import { NAME_MAX, QUESTION_MAX, validateQuestion } from './question-rules';

const PAGE_SIZE = 5;

/** S1: published questions & answers plus an "Ask a question" form (moderated). */
@Component({
  selector: 'sc-product-qa',
  imports: [LocalDatePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mt-8 max-w-2xl" aria-labelledby="qa-heading">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="qa-heading" class="text-2xl">{{ 'qa.title' | t }}</h2>
        @if (!formOpen()) {
          <button type="button" class="btn-outline" (click)="formOpen.set(true)">
            {{ 'qa.ask' | t }}
          </button>
        }
      </div>

      @if (submitted()) {
        <p class="mb-4 rounded-lg bg-success-soft px-4 py-3 text-sm text-success" role="status">
          {{ 'qa.sent' | t }}
        </p>
      }

      @if (formOpen()) {
        <form class="card mb-6 space-y-4 p-4 sm:p-5" novalidate (submit)="submit($event)">
          @if (!auth.isLoggedIn()) {
            <div>
              <label class="label" for="qa-name">{{ 'qa.name' | t }}</label>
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
            <label class="label" for="qa-question">{{ 'qa.question' | t }}</label>
            <textarea
              id="qa-question"
              class="input min-h-24"
              [maxLength]="questionMax"
              [value]="question()"
              (input)="question.set($any($event.target).value)"
              [attr.aria-invalid]="!!formError()"
              aria-describedby="qa-error"
            ></textarea>
            @if (formError(); as problem) {
              <p id="qa-error" class="field-error" role="alert">{{ problem | t }}</p>
            }
          </div>
          <div class="flex flex-wrap gap-2">
            <button class="btn-primary" type="submit" [disabled]="sending()">
              {{ (sending() ? 'qa.sending' : 'qa.send') | t }}
            </button>
            <button class="btn hover:text-brand-600" type="button" (click)="formOpen.set(false)">
              {{ 'qa.cancel' | t }}
            </button>
          </div>
        </form>
      }

      @if (first.isLoading()) {
        <div class="skeleton h-16"></div>
      } @else if (first.error()) {
        <p class="text-sm text-muted">
          {{ 'qa.failed' | t }}
          <button
            type="button"
            class="font-semibold text-brand-600 underline underline-offset-4"
            (click)="first.reload()"
          >
            {{ 'common.tryAgain' | t }}
          </button>
        </p>
      } @else {
        <ul class="space-y-4">
          @for (q of items(); track q.id) {
            <li class="card p-4">
              <p class="font-bold">{{ q.question }}</p>
              <p class="mt-0.5 text-[13px] text-muted">
                {{ authorName(q.author_name) | t }}
                @if (q.created_at) {
                  · {{ q.created_at | localDate }}
                }
              </p>
              @if (q.answer) {
                <p class="mt-2.5 rounded-md bg-brand-100 px-4 py-3 text-[15px] leading-relaxed">
                  {{ q.answer }}
                </p>
              }
            </li>
          } @empty {
            <li class="text-sm text-muted">{{ 'qa.none' | t }}</li>
          }
        </ul>
        @if (canShowMore()) {
          <button
            type="button"
            class="mt-2 min-h-11 text-sm font-semibold text-brand-600 underline-offset-4 hover:underline disabled:opacity-50"
            [disabled]="loadingMore()"
            (click)="showMore()"
          >
            {{ (loadingMore() ? 'common.loading' : 'qa.more') | t }}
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
  protected readonly authorName = authorName;

  protected readonly first = rxResource({
    id: onceFromServer('questions'),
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
  protected readonly formError = signal<Message | null>(null);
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
    const draft = { question: this.question(), name: this.name() };
    const error = validateQuestion(draft, isGuest);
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
