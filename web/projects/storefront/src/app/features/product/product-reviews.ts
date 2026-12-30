import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { StarsComponent } from '../../shared/stars';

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
      <ul class="divide-y divide-line">
        @for (review of reviews.value()?.items; track review.id) {
          <li class="py-5 first:pt-0">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <sc-stars [rating]="review.rating" />
              <span class="text-sm font-semibold">{{ review.author_name }}</span>
              @if (review.is_verified_purchase) {
                <span class="inline-flex items-center gap-1 text-xs font-medium text-green-800">
                  <sc-icon name="badge-check" class="size-4" />{{ 'reviews.verified' | t }}
                </span>
              }
            </div>
            @if (review.title) {
              <p class="mt-2 font-semibold">{{ review.title }}</p>
            }
            @if (review.body) {
              <p class="mt-1 text-[15px] leading-relaxed text-gray-700">{{ review.body }}</p>
            }
            @if (review.reply) {
              <p class="mt-3 rounded-xl bg-brand-50 px-4 py-3 text-sm">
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

  protected readonly reviews = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.catalog.reviews(params),
  });
}
