import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';

import { Analytics } from '../../core/analytics.service';
import { itemFromProduct } from '../../core/analytics-events';
import { errorMessage, isNotFound } from '../../core/api';
import { Category, CategoryNode, ProductDetail, ProductImage } from '../../core/api.types';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { categoryPath } from '../../core/category-tree';
import { DeliveryStore } from '../../core/delivery.store';
import { I18nStore } from '../../core/i18n.store';
import { PageContext } from '../../core/page-context';
import { onceFromServer } from '../../core/page-data';
import { RecentlyViewedStore } from '../../core/recently-viewed.store';
import { Seo } from '../../core/seo';
import { productSeoDescription, productSeoTitle } from '../../core/seo-copy';
import { CatalogService } from '../../core/services';
import { SettingsStore } from '../../core/settings.store';
import {
  StructuredData,
  breadcrumbJsonLd,
  productBreadcrumbs,
  productJsonLd,
} from '../../core/structured-data';
import { TPipe } from '../../core/t.pipe';
import { WishlistStore } from '../../core/wishlist.store';
import { IconComponent } from '../../shared/icon';
import { BreadcrumbComponent } from '../../shared/page-head';
import { ProductRowComponent } from '../../shared/product-row';
import { ErrorStateComponent } from '../../shared/state-views';
import { NotFoundPage } from '../content/not-found.page';
import { BuyBoxComponent } from './buy-box';
import { ProductGalleryComponent } from './product-gallery';
import { ProductQaComponent } from './product-qa';
import { ProductTab, ProductTabsComponent } from './product-tabs';
import { TopSellingComponent } from './top-selling';
import { RETURN_WINDOW_DAYS, isReturnable } from './returnable';
import { Selection, initialSelection, photosFor } from './variant-picker';

const NO_PHOTO: ProductImage = { id: 0, url: PLACEHOLDER_IMAGE, alt: null, color_value_id: null };

@Component({
  selector: 'sc-product-page',
  imports: [
    BreadcrumbComponent,
    BuyBoxComponent,
    ErrorStateComponent,
    IconComponent,
    NotFoundPage,
    ProductGalleryComponent,
    ProductQaComponent,
    ProductRowComponent,
    ProductTabsComponent,
    TPipe,
    TopSellingComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product.page.html',
})
export class ProductPage {
  private readonly catalog = inject(CatalogService);
  private readonly pageContext = inject(PageContext);
  private readonly wishlist = inject(WishlistStore);
  private readonly details = viewChild<ElementRef<HTMLElement>>('details');
  protected readonly i18n = inject(I18nStore);

  readonly slug = input.required<string>();

  protected readonly product = rxResource({
    id: onceFromServer('product'),
    params: () => this.slug(),
    stream: ({ params }) => this.catalog.product(params),
  });
  private readonly related = rxResource({
    id: onceFromServer('related'),
    params: () => this.slug(),
    stream: ({ params }) => this.catalog.related(params),
  });
  private readonly tree = toSignal(
    this.catalog.categoryTree().pipe(catchError(() => of([] as CategoryNode[]))),
    { initialValue: [] as CategoryNode[] },
  );

  protected readonly p = computed(() => (this.product.hasValue() ? this.product.value() : null));
  protected readonly isMissing = computed(() => isNotFound(this.product.error()));
  protected readonly errorText = computed(() => errorMessage(this.product.error()));
  protected readonly name = computed(() => {
    const p = this.p();
    return p ? this.i18n.pick(p.name_en, p.name_bn) : '';
  });
  protected readonly trail = computed(() => {
    const own: Category | undefined = this.p()?.categories[0];
    if (!own) return [];
    const inMenu = categoryPath(this.tree(), own.slug);
    return (inMenu.length ? inMenu : [own]).map((category) => ({
      name: this.i18n.pick(category.name_en, category.name_bn),
      link: ['/category', category.slug],
    }));
  });

  /** Starts again whenever a different product loads. */
  protected readonly selection = linkedSignal<Selection>(() => {
    const p = this.p();
    return p ? initialSelection(p.attributes, p.variants) : {};
  });
  protected readonly tab = linkedSignal<string, ProductTab>({
    source: this.slug,
    computation: () => 'description',
  });
  /** An alt text that only repeats the English name gives way to the name in the active language. */
  protected readonly photos = computed(() => {
    const p = this.p();
    const photos = photosFor(p?.images ?? [], this.selection()).map((photo) =>
      photo.alt === p?.name_en ? { ...photo, alt: null } : photo,
    );
    return photos.length ? photos : [NO_PHOTO];
  });
  protected readonly isSaved = computed(() => this.wishlist.ids().has(this.p()?.id ?? 0));
  /** Products of the same categories, or best sellers while there are no others. */
  protected readonly alsoLike = computed(() => {
    if (!this.related.hasValue()) return [];
    const { related, top_selling } = this.related.value();
    return related.length ? related : top_selling;
  });

  constructor() {
    const seo = inject(Seo);
    const analytics = inject(Analytics);
    const structured = inject(StructuredData);
    const recent = inject(RecentlyViewedStore);
    const brand = inject(SettingsStore).brand;
    const deliveryDays = inject(DeliveryStore).days;
    effect(() => {
      const p = this.p();
      if (!p) return;
      untracked(() => {
        analytics.track({ type: 'view_item', item: itemFromProduct(p) });
        recent.record(p.id);
      });
    });
    effect(() => {
      const p = this.p();
      const terms = {
        returnDays: p && isReturnable(p.categories) ? RETURN_WINDOW_DAYS : null,
        deliveryDays: deliveryDays(),
      };
      structured.set('product', p ? productJsonLd(structured.origin, p, brand(), terms) : null);
      structured.set(
        'breadcrumb',
        p ? breadcrumbJsonLd(structured.origin, productBreadcrumbs(p)) : null,
      );
      const name = this.name();
      this.pageContext.product.set(p ? { name, path: `/product/${p.slug}` } : null);
      if (!p) return;
      const photo = p.images[0]?.url;
      seo.set(productSeoTitle(p), productSeoDescription(p), photo, {
        type: 'product',
        imageAlt: name,
        productMeta: {
          price: Number(p.price_min).toFixed(2),
          currency: 'BDT',
          availability: p.in_stock ? 'in stock' : 'out of stock',
        },
      });
    });
    inject(DestroyRef).onDestroy(() => {
      structured.set('product', null);
      structured.set('breadcrumb', null);
      this.pageContext.product.set(null);
    });
  }

  protected toggleWishlist({ id, slug }: ProductDetail): void {
    void this.wishlist.toggle(id, `/product/${slug}`);
  }

  protected openReviews(): void {
    this.tab.set('reviews');
    this.details()?.nativeElement.scrollIntoView();
  }
}
