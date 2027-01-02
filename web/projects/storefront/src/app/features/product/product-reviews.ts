import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { StarsComponent } from '../../shared/stars';
import { authorName } from './author-name';

/** What customers wrote about a product, with the shop's answers. */
@Component({
  selector: 'sc-product-reviews',
  imports: [IconComponent, StarsComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-2xl' },
  template: `
    @if (reviews.isLoading()) {
      <div class="skeleton h-24"></div>
    } @else if (reviews.error()) {
      <p class="text-sm text-muted">
        {{ 'reviews.failed' | t }}
        <button
          type="button"
          class="font-semibold text-brand-600 underline underline-offset-4"
          (click)="reviews.reload()"
        >
          {{ 'common.tryAgain' | t }}
        </button>
      </p>
    } @else {
      <ul class="space-y-4">
        @for (review of reviews.value()?.items; track review.id) {
          <li class="card p-4">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <sc-stars [rating]="review.rating" />
              <span class="text-base font-bold">{{ authorName(review.author_name) | t }}</span>
              @if (review.is_verified_purchase) {
                <span class="inline-flex items-center gap-1 text-xs font-medium text-success">
                  <sc-icon name="badge-check" class="size-4" />{{ 'reviews.verified' | t }}
                </span>
              }
            </div>
            @if (review.title) {
              <p class="mt-2 font-bold">{{ review.title }}</p>
            }
            @if (review.body) {
              <p class="mt-1 text-sm leading-relaxed">{{ review.body }}</p>
            }
            @if (review.reply) {
              <p class="mt-3 rounded-md bg-brand-100 px-4 py-3 text-sm">
                <b class="font-semibold">{{ 'reviews.reply' | t }}</b> {{ review.reply }}
              </p>
            }
          </li>
        } @empty {
          <li class="text-sm text-muted">{{ 'reviews.none' | t }}</li>
        }
      </ul>
    }
  `,
})
export class ProductReviewsComponent {
  private readonly catalog = inject(CatalogService);
  readonly slug = input.required<string>();

  protected readonly authorName = authorName;
  protected readonly reviews = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.catalog.reviews(params),
  });
}
