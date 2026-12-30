import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { HomeSection, Paged, ProductCard } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { ProductGridComponent } from '../../shared/product-grid';
import { SectionHeadComponent } from '../../shared/section-head';
import { sectionQuery } from './home-sections';
import { appendUnique, hasMore } from './load-more';

/** "More to love": a grid of products with a button that adds the next ones below. */
@Component({
  selector: 'sc-more-to-love',
  imports: [ProductGridComponent, SectionHeadComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!page() || items().length) {
      <section class="container-sc mt-14 sm:mt-20" [attr.aria-label]="title()">
        <sc-section-head [title]="title()" />
        <sc-product-grid [products]="items()" [loading]="!page()" [dense]="false" />
        @if (isLoadingMore()) {
          <!-- Reserve the next page's space so the footer doesn't jump (CLS). -->
          <sc-product-grid class="mt-7 block sm:mt-9" [loading]="true" [dense]="false" />
        }
        @if (canLoadMore()) {
          <div class="mt-9 flex justify-center">
            <button
              type="button"
              class="btn-outline min-w-52"
              [disabled]="isLoadingMore()"
              (click)="loadMore()"
            >
              {{ (isLoadingMore() ? 'common.loading' : 'home.loadMore') | t }}
            </button>
          </div>
        }
      </section>
    }
  `,
})
export class MoreToLoveComponent {
  private readonly catalog = inject(CatalogService);
  private readonly toasts = inject(Toasts);
  private readonly i18n = inject(I18nStore);

  readonly section = input.required<HomeSection>();
  /** The first products, or null while they load. */
  readonly page = input.required<Paged<ProductCard[]> | null>();

  private readonly query = computed(() => sectionQuery(this.section()));
  private readonly extra = signal<readonly ProductCard[]>([]);
  private readonly pagesShown = signal(1);
  protected readonly isLoadingMore = signal(false);

  protected readonly title = computed(
    () =>
      this.i18n.pick(this.section().title_en ?? '', this.section().title_bn) ||
      this.i18n.t('home.moreToLove'),
  );
  protected readonly items = computed(() => appendUnique(this.page()?.items ?? [], this.extra()));
  protected readonly canLoadMore = computed(() => {
    const first = this.page();
    return !!first && hasMore(this.pagesShown(), first.meta.limit, first.meta.total);
  });

  protected async loadMore(): Promise<void> {
    if (this.isLoadingMore()) return;
    const next = this.pagesShown() + 1;
    this.isLoadingMore.set(true);
    try {
      const page = await firstValueFrom(this.catalog.products({ ...this.query(), page: next }));
      this.extra.update((list) => appendUnique(list, page.items));
      this.pagesShown.set(next);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.isLoadingMore.set(false);
    }
  }
}
