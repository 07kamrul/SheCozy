import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Params } from '@angular/router';

import { HomeSection, Paged, ProductCard } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { TPipe } from '../../core/t.pipe';
import { ProductGridComponent } from '../../shared/product-grid';
import { ProductRowComponent } from '../../shared/product-row';
import { SectionHeadComponent } from '../../shared/section-head';

const ROW_TYPES: readonly HomeSection['type'][] = ['product_carousel', 'flash_deal'];

/** Products chosen by the settings of a home section, as a row to swipe or as a grid. */
@Component({
  selector: 'sc-product-section',
  imports: [ProductGridComponent, ProductRowComponent, SectionHeadComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!page() || page()?.items?.length) {
      <section class="container-sc mt-14 sm:mt-20" [attr.aria-label]="title() || null">
        <sc-section-head
          [title]="title()"
          [link]="allLink()"
          [params]="allParams()"
          [linkText]="'home.viewAll' | t"
        />
        @if (isRow()) {
          <sc-product-row [products]="page()?.items ?? null" [label]="title()" />
        } @else {
          <sc-product-grid [products]="page()?.items ?? []" [loading]="!page()" />
        }
      </section>
    }
  `,
})
export class ProductSectionComponent {
  private readonly i18n = inject(I18nStore);

  readonly section = input.required<HomeSection>();
  /** The products, or null while they load. Without products the whole section is left out. */
  readonly page = input.required<Paged<ProductCard[]> | null>();

  protected readonly title = computed(() =>
    this.i18n.pick(this.section().title_en ?? '', this.section().title_bn),
  );
  protected readonly isRow = computed(() => ROW_TYPES.includes(this.section().type));
  protected readonly allLink = computed(() => {
    const { category } = this.section().config;
    return category ? ['/category', category] : '/shop';
  });
  protected readonly allParams = computed<Params>(() => {
    const { tag, sort } = this.section().config;
    return { ...(tag ? { tag } : {}), ...(sort ? { sort } : {}) };
  });
}
