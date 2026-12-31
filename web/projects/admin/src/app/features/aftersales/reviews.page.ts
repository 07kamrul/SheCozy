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
import { AfterSalesApi, PAGE_SIZE } from '../../core/admin.services';
import { AdminReview } from '../../core/admin.types';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

type ReviewStatus = 'pending' | 'published' | 'rejected';
const MAX_STARS = 5;

@Component({
  selector: 'sca-reviews-page',
  imports: [RouterLink, DatePipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-ink">Reviews</h1>
        <p class="mt-0.5 text-sm text-muted">
          Moderate verified buyer reviews and post store replies.
        </p>
      </div>
      <div class="inline-flex rounded-full border border-line bg-white p-1 shadow-xs" role="group">
        @for (t of tabs; track t) {
          <button
            type="button"
            class="rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition"
            [class]="tab() === t ? 'bg-sidebar text-white' : 'text-muted hover:text-ink'"
            [attr.aria-pressed]="tab() === t"
            (click)="tab.set(t)"
          >
            {{ t || 'All' }}
          </button>
        }
      </div>
    </div>

    <div class="space-y-3.5">
      @for (r of reviews.value()?.items ?? []; track r.id) {
        <article class="card p-5">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p class="text-base tracking-tight text-amber-500" [attr.aria-label]="r.rating + ' of 5 stars'">
                {{ stars(r.rating) }}
              </p>
              <p class="mt-1 font-bold text-ink">{{ r.title }}</p>
              <p class="mt-0.5 text-xs text-muted">
                <span class="font-medium text-ink">{{ r.author_name ?? 'Customer' }}</span>
                · {{ r.created_at | date: 'd MMM y' }}
                @if (r.is_verified_purchase) {
                  · <span class="font-semibold text-success">Verified purchase</span>
                }
                ·
                <a
                  [routerLink]="['/products', r.product_id]"
                  class="font-semibold text-brand-500 hover:underline"
                >
                  {{ r.product_name ?? 'Product #' + r.product_id }}
                </a>
              </p>
            </div>
            <sca-status [value]="r.status" />
          </div>

          @if (r.body) {
            <p class="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink">{{ r.body }}</p>
          }
          @if (r.reply && replyFor() !== r.id) {
            <div class="mt-3 rounded-xl border border-brand-200 bg-brand-50/70 px-3.5 py-2.5 text-sm">
              <span class="font-bold text-brand-500">Our reply:</span> {{ r.reply }}
            </div>
          }

          @if (canWrite()) {
            @if (replyFor() === r.id) {
              <div class="mt-3 space-y-2.5">
                <textarea
                  class="input min-h-20"
                  maxlength="1000"
                  placeholder="Write a helpful store response…"
                  [value]="replyText()"
                  (input)="replyText.set($any($event.target).value)"
                ></textarea>
                <div class="flex gap-2">
                  <button
                    type="button"
                    class="btn-primary py-1.5 text-xs"
                    [disabled]="busy()"
                    (click)="saveReply(r)"
                  >
                    Save reply
                  </button>
                  <button
                    type="button"
                    class="btn-outline py-1.5 text-xs"
                    (click)="replyFor.set(null)"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            } @else {
              <div class="mt-4 flex flex-wrap gap-2">
                @if (r.status !== 'published') {
                  <button
                    type="button"
                    class="btn-outline py-1.5 text-xs text-ink"
                    [disabled]="busy()"
                    (click)="setStatus(r, 'published')"
                  >
                    Publish
                  </button>
                }
                @if (r.status !== 'rejected') {
                  <button
                    type="button"
                    class="btn-outline border-error/40 py-1.5 text-xs text-error hover:bg-error-soft/50"
                    [disabled]="busy()"
                    (click)="setStatus(r, 'rejected')"
                  >
                    Reject
                  </button>
                }
                <button
                  type="button"
                  class="btn-outline py-1.5 text-xs text-ink"
                  (click)="startReply(r)"
                >
                  {{ r.reply ? 'Edit reply' : 'Reply' }}
                </button>
              </div>
            }
          }
        </article>
      } @empty {
        <div class="card py-12 text-center text-sm text-muted">
          {{ reviews.isLoading() ? 'Loading…' : 'No reviews here.' }}
        </div>
      }
    </div>

    @if (reviews.error()) {
      <p class="field-error mt-3">
        Could not load reviews.
        <button type="button" class="underline" (click)="reviews.reload()">Retry</button>
      </p>
    }
    @if (reviews.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="page()"
        [total]="reviews.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class ReviewsPage {
  private readonly api = inject(AfterSalesApi);
  private readonly auth = inject(AdminAuth);
  private readonly runner = actionRunner();

  protected readonly tabs = ['pending', 'published', 'rejected', ''];
  protected readonly pageSize = PAGE_SIZE;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('reviews.moderate'));
  protected readonly tab = signal('pending');
  protected readonly page = linkedSignal(() => (this.tab(), 1));
  protected readonly replyFor = signal<number | null>(null);
  protected readonly replyText = signal('');
  protected readonly reviews = rxResource({
    params: () => ({ status: this.tab() || null, page: this.page() }),
    stream: ({ params }) => this.api.reviews(params),
  });

  protected stars(rating: number): string {
    const n = Math.max(0, Math.min(MAX_STARS, Math.round(rating)));
    return '★'.repeat(n) + '☆'.repeat(MAX_STARS - n);
  }

  protected startReply(r: AdminReview): void {
    this.replyText.set(r.reply ?? '');
    this.replyFor.set(r.id);
  }

  protected async setStatus(r: AdminReview, status: ReviewStatus): Promise<void> {
    if (
      await this.runner.run(
        () => firstValueFrom(this.api.moderate(r.id, { status })),
        `Review ${status}`,
      )
    )
      this.reviews.reload();
  }

  protected async saveReply(r: AdminReview): Promise<void> {
    const reply = this.replyText().trim() || null;
    if (
      await this.runner.run(() => firstValueFrom(this.api.moderate(r.id, { reply })), 'Reply saved')
    ) {
      this.replyFor.set(null);
      this.reviews.reload();
    }
  }
}
