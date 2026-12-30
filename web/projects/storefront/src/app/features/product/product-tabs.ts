import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  model,
} from '@angular/core';

import { ProductDetail } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { TPipe } from '../../core/t.pipe';
import { TabListDirective } from '../../shared/tab-list.directive';
import { DeliveryInfoComponent } from './delivery-info';
import { ProductReviewsComponent } from './product-reviews';
import { isReturnable } from './returnable';

export type ProductTab = 'description' | 'reviews' | 'delivery';

const TAB =
  '-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition sm:px-5 sm:text-base';

/** Description, reviews, and delivery with returns. The reviews load when they are opened. */
@Component({
  selector: 'sc-product-tabs',
  imports: [DeliveryInfoComponent, ProductReviewsComponent, TPipe, TabListDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div
      scTabList
      role="tablist"
      class="no-scrollbar -mx-4 flex overflow-x-auto border-b border-line px-1 sm:mx-0 sm:px-0"
      [attr.aria-label]="'product.details' | t"
    >
      @for (item of tabs(); track item.id) {
        <button
          type="button"
          role="tab"
          [id]="'tab-' + item.id"
          [class]="
            look +
            (tab() === item.id
              ? ' border-brand-500 text-brand-600'
              : ' border-transparent text-muted hover:text-ink')
          "
          [attr.aria-controls]="'panel-' + item.id"
          [attr.aria-selected]="tab() === item.id"
          [tabIndex]="tab() === item.id ? 0 : -1"
          (click)="tab.set(item.id)"
        >
          {{ item.label }}
        </button>
      }
    </div>
    @let p = product();
    <div
      id="panel-description"
      role="tabpanel"
      aria-labelledby="tab-description"
      class="py-6"
      [hidden]="tab() !== 'description'"
    >
      @if (p.description_html) {
        <div class="prose-sc max-w-2xl" [innerHTML]="p.description_html"></div>
      } @else {
        <p class="text-sm text-muted">{{ 'product.noDescription' | t }}</p>
      }
    </div>
    <div
      id="panel-reviews"
      role="tabpanel"
      aria-labelledby="tab-reviews"
      class="py-6"
      [hidden]="tab() !== 'reviews'"
    >
      @if (wantsReviews()) {
        <sc-product-reviews [slug]="p.slug" />
      }
    </div>
    <div
      id="panel-delivery"
      role="tabpanel"
      aria-labelledby="tab-delivery"
      class="py-6"
      [hidden]="tab() !== 'delivery'"
    >
      <sc-delivery-info [isReturnable]="canComeBack()" />
    </div>
  `,
})
export class ProductTabsComponent {
  private readonly i18n = inject(I18nStore);
  readonly product = input.required<ProductDetail>();
  readonly tab = model<ProductTab>('description');

  protected readonly look = TAB;
  protected readonly tabs = computed<readonly { id: ProductTab; label: string }[]>(() => [
    { id: 'description', label: this.i18n.t('product.description') },
    {
      id: 'reviews',
      label: this.i18n.t('reviews.tab', { count: this.product().review_count }),
    },
    { id: 'delivery', label: this.i18n.t('product.deliveryReturns') },
  ]);
  /** True from the first look at the reviews, so that going back and forth doesn't load them again. */
  protected readonly wantsReviews = linkedSignal<{ slug: string; tab: ProductTab }, boolean>({
    source: () => ({ slug: this.product().slug, tab: this.tab() }),
    computation: ({ slug, tab }, before) =>
      tab === 'reviews' || (before?.source.slug === slug && before.value),
  });
  protected readonly canComeBack = computed(() => isReturnable(this.product().categories));
}
