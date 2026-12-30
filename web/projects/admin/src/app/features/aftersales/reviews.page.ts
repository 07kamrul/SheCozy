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
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Reviews</h1>
      <div class="flex gap-1">
        @for (t of tabs; track t) {
          <button
            class="rounded-full px-3 py-1 text-sm capitalize"
            [class]="tab() === t ? 'bg-ink text-white' : 'bg-white border border-line'"
            (click)="tab.set(t)"
          >
            {{ t || 'All' }}
          </button>
        }
      </div>
    </div>
    <div class="space-y-3">
      @for (r of reviews.value()?.items ?? []; track r.id) {
        <article class="card p-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p class="text-amber-500" [attr.aria-label]="r.rating + ' of 5 stars'">
                {{ stars(r.rating) }}
              </p>
              <p class="font-semibold">{{ r.title }}</p>
              <p class="text-xs text-muted">
                {{ r.author_name ?? 'Customer' }} · {{ r.created_at | date: 'd MMM y' }}
                @if (r.is_verified_purchase) {
                  · <span class="text-green-700">Verified purchase</span>
                }
                ·
                <a
                  [routerLink]="['/products', r.product_id]"
                  class="text-brand-600 hover:underline"
                  >{{ r.product_name ?? 'Product #' + r.product_id }}</a
                >
              </p>
            </div>
            <sca-status [value]="r.status" />
          </div>
          @if (r.body) {
            <p class="mt-2 whitespace-pre-line text-sm">{{ r.body }}</p>
          }
          @if (r.reply && replyFor() !== r.id) {
            <p class="mt-2 rounded bg-brand-50 p-2 text-sm"><b>Our reply:</b> {{ r.reply }}</p>
          }
          @if (canWrite()) {
            @if (replyFor() === r.id) {
              <div class="mt-2 space-y-2">
                <textarea
                  class="input min-h-16"
                  maxlength="1000"
                  [value]="replyText()"
                  (input)="replyText.set($any($event.target).value)"
                ></textarea>
                <div class="flex gap-2">
                  <button class="btn-primary py-1" [disabled]="busy()" (click)="saveReply(r)">
                    Save reply</button
                  ><button class="btn-outline py-1" (click)="replyFor.set(null)">Cancel</button>
                </div>
              </div>
            } @else {
              <div class="mt-3 flex flex-wrap gap-2 text-sm">
                @if (r.status !== 'published') {
                  <button
                    class="btn-outline py-1"
                    [disabled]="busy()"
                    (click)="setStatus(r, 'published')"
                  >
                    Publish
                  </button>
                }
                @if (r.status !== 'rejected') {
                  <button
                    class="btn-outline py-1 text-red-600"
                    [disabled]="busy()"
                    (click)="setStatus(r, 'rejected')"
                  >
                    Reject
                  </button>
                }
                <button class="btn-outline py-1" (click)="startReply(r)">
                  {{ r.reply ? 'Edit reply' : 'Reply' }}
                </button>
              </div>
            }
          }
        </article>
      } @empty {
        <p class="card p-8 text-center text-sm text-muted">
          {{ reviews.isLoading() ? 'Loading…' : 'No reviews here.' }}
        </p>
      }
    </div>
    @if (reviews.error()) {
      <p class="field-error mt-2">
        Could not load reviews. <button class="underline" (click)="reviews.reload()">Retry</button>
      </p>
    }
    @if (reviews.hasValue()) {
      <sc-pagination
        class="mt-4 block"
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
