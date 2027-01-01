import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Params } from '@angular/router';

import { HomeSection, Paged, ProductCard } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { ProductGridComponent } from '../../shared/product-grid';
import { SectionHeadComponent } from '../../shared/section-head';

/** White boxed 6-column product grid section matching brashopbd.com homepage showcases. */
@Component({
  selector: 'sc-product-section',
  imports: [ProductGridComponent, SectionHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!page() || page()?.items?.length) {
      <section class="container-sc mt-4" [attr.aria-label]="title() || null">
        <div class="rounded-[4px] bg-white px-2.5 py-4 shadow-sm md:px-4 md:py-3.5">
          <sc-section-head
            [title]="title()"
            [link]="allLink()"
            [params]="allParams()"
            [linkText]="seeMoreLabel()"
          />
          <sc-product-grid [products]="page()?.items ?? []" [loading]="!page()" [expected]="12" />
        </div>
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
  protected readonly seeMoreLabel = computed(() =>
    this.i18n.locale() === 'bn' ? 'আরও দেখুন' : 'SEE MORE',
  );
  protected readonly allLink = computed(() => {
    const { category } = this.section().config;
    return category ? ['/category', category] : '/shop';
  });
  protected readonly allParams = computed<Params>(() => {
    const { tag, sort } = this.section().config;
    return { ...(tag ? { tag } : {}), ...(sort ? { sort } : {}) };
  });
}
