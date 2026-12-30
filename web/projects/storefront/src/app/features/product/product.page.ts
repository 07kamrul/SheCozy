import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NgOptimizedImage } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { Analytics } from '../../core/analytics.service';
import { itemFromProduct } from '../../core/analytics-events';
import { errorMessage } from '../../core/api';
import { CartStore } from '../../core/cart.store';
import { CompareStore } from '../../core/compare.store';
import { I18nStore } from '../../core/i18n.store';
import { SettingsStore } from '../../core/settings.store';
import { TPipe } from '../../core/t.pipe';
import { BD_PHONE_PATTERN, TakaPipe } from '../../core/format';
import { PageContext } from '../../core/page-context';
import { RecentlyViewedStore } from '../../core/recently-viewed.store';
import { Seo } from '../../core/seo';
import {
  StructuredData,
  breadcrumbJsonLd,
  productBreadcrumbs,
  productJsonLd,
} from '../../core/structured-data';
import { CatalogService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { WishlistStore } from '../../core/wishlist.store';
import { InViewDirective } from '../../shared/in-view.directive';
import { RecentlyViewedComponent } from '../../shared/recently-viewed';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { ProductCardComponent } from '../../shared/product-card';
import { StarsComponent } from '../../shared/stars';
import { ErrorStateComponent } from '../../shared/state-views';
import { ProductQaComponent } from './product-qa';
import { ShareButtonsComponent } from './share-buttons';
import { SizeChartDialogComponent } from './size-chart-dialog';
import { StickyBuyBarComponent } from './sticky-buy-bar';
import { TopSellingComponent } from './top-selling';
import { parseVideoUrl } from './video-embed';
import { Selection, initialSelection, isValueAvailable, matchVariant } from './variant-picker';

const LOW_STOCK = 5;
const MAX_QTY = 10;

@Component({
  selector: 'sc-product-page',
  imports: [
    RouterLink,
    NgOptimizedImage,
    TakaPipe,
    StarsComponent,
    ProductCardComponent,
    SizeChartDialogComponent,
    ErrorStateComponent,
    InViewDirective,
    ProductQaComponent,
    ShareButtonsComponent,
    StickyBuyBarComponent,
    TopSellingComponent,
    RecentlyViewedComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product.page.html',
})
export class ProductPage {
  private readonly catalog = inject(CatalogService);
  private readonly pageContext = inject(PageContext);
  protected readonly wishlist = inject(WishlistStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  protected readonly cart = inject(CartStore);
  protected readonly compare = inject(CompareStore);
  protected readonly i18n = inject(I18nStore);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly settings = inject(SettingsStore).settings;

  readonly slug = input.required<string>();

  protected readonly product = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.catalog.product(params),
  });
  protected readonly related = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.catalog.related(params),
  });
  protected readonly reviews = rxResource({
    params: () => this.slug(),
    stream: ({ params }) => this.catalog.reviews(params),
  });

  protected readonly p = computed(() => (this.product.hasValue() ? this.product.value() : null));
  protected readonly errorText = computed(() => errorMessage(this.product.error()));

  /** Resets whenever a different product loads. */
  protected readonly selection = linkedSignal<Selection>(() => {
    const p = this.p();
    return p ? initialSelection(p.attributes, p.variants) : {};
  });
  protected readonly activeImage = linkedSignal(() => 0);
  protected readonly qty = linkedSignal(() => (this.p() ? 1 : 1));
  protected readonly tab = signal<'description' | 'reviews' | 'delivery'>('description');
  protected readonly sizeChartOpen = signal(false);
  protected readonly optionsModalOpen = signal(false);
  protected readonly zoom = signal<{ x: number; y: number } | null>(null);
  protected readonly attempted = signal(false);
  protected readonly alertPhone = signal('');
  /** Main buy buttons on screen? Drives the sticky mobile bar (D4). */
  protected readonly buyButtonsInView = signal(true);
  protected readonly stickyBarVisible = computed(() => {
    const p = this.p();
    return !!p && p.in_stock && this.variant()?.in_stock !== false && !this.buyButtonsInView();
  });
  protected readonly saved = computed(() => {
    const p = this.p();
    return !!p && this.wishlist.ids().has(p.id);
  });

  protected readonly compareEnabled = computed(() => this.settings().features.compare);
  protected readonly compared = computed(() => {
    const p = this.p();
    return !!p && this.compare.ids().includes(p.id);
  });
  protected readonly video = computed(() => parseVideoUrl(this.p()?.video_url));
  /** The video is the slide after the last photo. */
  protected readonly showVideo = computed(
    () => this.video() !== null && this.activeImage() === this.images().length,
  );
  /** Safe: built by parseVideoUrl from an allow-listed host and a validated video id. */
  protected readonly embedSrc = computed<SafeResourceUrl | null>(() => {
    const v = this.video();
    return v?.kind === 'embed' ? this.sanitizer.bypassSecurityTrustResourceUrl(v.src) : null;
  });

  protected readonly variant = computed(() => {
    const p = this.p();
    return p ? matchVariant(p.attributes, p.variants, this.selection()) : null;
  });
  protected readonly price = computed(() => this.variant()?.price ?? this.p()?.price_min ?? '0');
  protected readonly comparePrice = computed(
    () => this.variant()?.compare_at_price ?? this.p()?.compare_at_price ?? null,
  );
  protected readonly showPriceRange = computed(
    () => !this.variant() && this.p() !== null && this.p()!.price_min !== this.p()!.price_max,
  );
  protected readonly maxQty = computed(() =>
    Math.min(MAX_QTY, this.variant()?.available ?? MAX_QTY),
  );
  protected readonly lowStock = computed(() => {
    const v = this.variant();
    return v !== null && v.in_stock && v.available <= LOW_STOCK;
  });
  protected readonly missingAttributes = computed(() => {
    const p = this.p();
    return p
      ? p.attributes.filter((a) => this.selection()[a.id] === undefined).map((a) => a.name_en)
      : [];
  });
  protected readonly activeViewers = computed(() => Math.max(1, this.p()?.active_viewers ?? 1));
  protected readonly totalViews = computed(() => Math.max(1, this.p()?.view_count ?? 1));
  protected readonly images = computed(() => {
    const p = this.p();
    if (!p || !p.images.length)
      return [{ id: 0, url: PLACEHOLDER_IMAGE, alt: p?.name_en ?? '', color_value_id: null }];
    // Show the selected colour's photos first.
    const colorIds = new Set(Object.values(this.selection()));
    return [...p.images].sort(
      (a, b) =>
        Number(colorIds.has(b.color_value_id ?? -1)) - Number(colorIds.has(a.color_value_id ?? -1)),
    );
  });

  constructor() {
    const seo = inject(Seo);
    const analytics = inject(Analytics);
    const structured = inject(StructuredData);
    const recent = inject(RecentlyViewedStore);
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
      structured.set('product', p ? productJsonLd(structured.origin, p) : null);
      structured.set(
        'breadcrumb',
        p ? breadcrumbJsonLd(structured.origin, productBreadcrumbs(p)) : null,
      );
    });
    effect(() => {
      const p = this.p();
      if (p)
        seo.set(
          p.seo_title || p.name_en,
          p.seo_description || p.short_description,
          p.images[0]?.url,
        );
    });
    effect(() => {
      const p = this.p();
      this.pageContext.product.set(p ? { name: p.name_en, path: `/product/${p.slug}` } : null);
    });
    effect(() => this.pageContext.stickyBarVisible.set(this.stickyBarVisible()));
    inject(DestroyRef).onDestroy(() => {
      structured.set('product', null);
      structured.set('breadcrumb', null);
      this.pageContext.product.set(null);
      this.pageContext.stickyBarVisible.set(false);
    });
  }

  protected isAvailable(attributeId: number, valueId: number): boolean {
    const p = this.p();
    return p ? isValueAvailable(attributeId, valueId, p.variants, this.selection()) : false;
  }

  protected choose(attributeId: number, valueId: number): void {
    this.selection.update((s) => ({ ...s, [attributeId]: valueId }));
    this.qty.set(1);
  }

  protected changeQty(delta: number): void {
    this.qty.update((q) => Math.max(1, Math.min(this.maxQty(), q + delta)));
  }

  protected async addToCart(buyNow = false): Promise<void> {
    this.attempted.set(true);
    if (this.missingAttributes().length > 0) {
      this.optionsModalOpen.set(true);
      return;
    }
    const v = this.variant();
    if (!v || !v.in_stock) return;
    const ok = await this.cart.add(v.id, this.qty());
    if (ok && buyNow) {
      this.cart.drawerOpen.set(false);
      void this.router.navigate(['/checkout']);
    }
  }

  protected toggleWishlist(): void {
    const p = this.p();
    if (p) void this.wishlist.toggle(p.id, `/product/${p.slug}`);
  }

  protected async requestStockAlert(): Promise<void> {
    const p = this.p();
    const v = this.variant();
    const phone = this.alertPhone().trim();
    if (!p || !v) return;
    if (!BD_PHONE_PATTERN.test(phone)) {
      this.toasts.error('Enter a valid Bangladeshi mobile number (01XXXXXXXXX).');
      return;
    }
    try {
      await firstValueFrom(this.catalog.stockAlert(p.slug, v.id, phone));
      this.toasts.success("We'll SMS you when it's back in stock.");
      this.alertPhone.set('');
    } catch (err) {
      this.toasts.error(errorMessage(err));
    }
  }

  protected onZoom(event: MouseEvent): void {
    const el = event.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    this.zoom.set({
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    });
  }
}
