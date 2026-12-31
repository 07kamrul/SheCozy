import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';

import { ProductDetail } from '../../core/api.types';
import { CartStore } from '../../core/cart.store';
import { CompareStore } from '../../core/compare.store';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { MessageKey } from '../../core/i18n/en';
import { PageContext } from '../../core/page-context';
import { SettingsStore } from '../../core/settings.store';
import { normalizeWhatsappNumber, whatsappLink } from '../../core/share-links';
import { TPipe } from '../../core/t.pipe';
import { WishlistStore } from '../../core/wishlist.store';
import { PromisesComponent } from '../../layout/promises';
import { IconComponent } from '../../shared/icon';
import { InViewDirective } from '../../shared/in-view.directive';
import { OptionChoice, OptionPickerComponent } from '../../shared/option-picker';
import { MAX_QTY, QtyStepperComponent } from '../../shared/qty-stepper';
import { StarsComponent } from '../../shared/stars';
import { unitKey } from '../../shared/unit';
import { OptionsDialogComponent } from './options-dialog';
import { orderMessage } from './order-message';
import { isReturnable } from './returnable';
import { ShareButtonsComponent } from './share-buttons';
import { SizeChartDialogComponent } from './size-chart-dialog';
import { StickyBuyBarComponent } from './sticky-buy-bar';
import { StockAlertComponent } from './stock-alert';
import { Selection, matchVariant, missingOptions } from './variant-picker';

const LOW_STOCK = 5;

/** Name, price and options of a product, with everything that leads to an order. */
@Component({
  selector: 'sc-buy-box',
  imports: [
    NgTemplateOutlet,
    IconComponent,
    InViewDirective,
    OptionPickerComponent,
    OptionsDialogComponent,
    PromisesComponent,
    QtyStepperComponent,
    ShareButtonsComponent,
    SizeChartDialogComponent,
    StarsComponent,
    StickyBuyBarComponent,
    StockAlertComponent,
    TPipe,
    TakaPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './buy-box.html',
})
export class BuyBoxComponent {
  private readonly router = inject(Router);
  private readonly wishlist = inject(WishlistStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly origin = inject(DOCUMENT).location?.origin ?? '';
  protected readonly cart = inject(CartStore);
  protected readonly compare = inject(CompareStore);
  protected readonly i18n = inject(I18nStore);

  readonly product = input.required<ProductDetail>();
  readonly selection = model.required<Selection>();
  /** The shopper pressed the stars. */
  readonly showReviews = output<void>();

  protected readonly most = MAX_QTY;
  protected readonly unitKey = unitKey;
  protected readonly path = computed(() => `/product/${this.product().slug}`);
  protected readonly name = computed(() =>
    this.i18n.pick(this.product().name_en, this.product().name_bn),
  );
  protected readonly canComeBack = computed(() => isReturnable(this.product().categories));

  // Options, price and stock
  protected readonly variant = computed(() =>
    matchVariant(this.product().attributes, this.product().variants, this.selection()),
  );
  protected readonly missing = computed(() =>
    this.i18n.list(
      missingOptions(this.product().attributes, this.selection()).map((attribute) =>
        this.i18n.pick(attribute.name_en, attribute.name_bn),
      ),
    ),
  );
  protected readonly qty = linkedSignal({ source: this.selection, computation: () => 1 });
  protected readonly price = computed(() => this.variant()?.price ?? this.product().price_min);
  protected readonly total = computed(() => Number(this.price()) * this.qty());
  protected readonly priceBefore = computed(() => {
    const before = this.variant()?.compare_at_price ?? this.product().compare_at_price;
    return before && Number(before) > Number(this.price()) ? before : null;
  });
  protected readonly percentOff = computed(() => {
    const before = Number(this.priceBefore());
    return before ? Math.round((1 - Number(this.price()) / before) * 100) : 0;
  });
  protected readonly hasPriceRange = computed(
    () => !this.variant() && this.product().price_min !== this.product().price_max,
  );
  protected readonly canBuy = computed(
    () => this.product().in_stock && this.variant()?.in_stock !== false,
  );
  protected readonly isLowOnStock = computed(() => {
    const variant = this.variant();
    return variant !== null && variant.in_stock && variant.available <= LOW_STOCK;
  });

  // Saving, comparing, and who else looked
  protected readonly isSaved = computed(() => this.wishlist.ids().has(this.product().id));
  protected readonly canCompare = computed(() => this.settings().features.compare);
  protected readonly isCompared = computed(() => this.compare.ids().includes(this.product().id));
  protected readonly viewers = computed(() => this.product().active_viewers ?? 1);
  protected readonly views = computed(() => Math.max(1, this.product().view_count ?? 1));

  /** Opens a chat with the order already written, or null while the shop has no number. */
  protected readonly whatsapp = computed(() => {
    const number = this.settings().whatsapp_number;
    if (!normalizeWhatsappNumber(number)) return null;
    const wish = {
      product: this.name(),
      options: this.chosenOptions(),
      qty: this.qty(),
      url: this.origin + this.path(),
    };
    return whatsappLink(number, orderMessage(this.i18n, wish));
  });

  protected readonly isSizeChartOpen = signal(false);
  /** The button that was pressed before every option was chosen. */
  protected readonly waiting = signal<MessageKey | null>(null);
  /** Set by the first try to buy without a choice; a new product starts without the reminder. */
  protected readonly hasTried = linkedSignal({ source: this.path, computation: () => false });
  /** Main buy buttons on screen? If not, phones show the bar at the bottom (D4). */
  protected readonly areButtonsInView = signal(true);
  protected readonly isBarVisible = computed(() => this.canBuy() && !this.areButtonsInView());

  constructor() {
    const page = inject(PageContext);
    effect(() => {
      page.stickyBarVisible.set(this.isBarVisible());
      page.hasOrderButton.set(this.canBuy() && this.whatsapp() !== null);
    });
    inject(DestroyRef).onDestroy(() => {
      page.stickyBarVisible.set(false);
      page.hasOrderButton.set(false);
    });
  }

  protected choose({ attributeId, valueId }: OptionChoice): void {
    this.selection.update((selection) => ({ ...selection, [attributeId]: valueId }));
  }

  protected async buy(button: 'product.addToCart' | 'product.buyNow'): Promise<void> {
    const variant = this.variant();
    if (!variant) {
      this.hasTried.set(true);
      this.waiting.set(button);
      return;
    }
    if (!variant.in_stock || this.cart.busy()) return; // a second tap must not add it again
    const isAdded = await this.cart.add(variant.id, this.qty());
    this.waiting.set(null);
    if (!isAdded || button !== 'product.buyNow') return;
    this.cart.drawerOpen.set(false);
    void this.router.navigate(['/checkout']);
  }

  protected goOn(): void {
    const button = this.waiting();
    if (button === 'product.addToCart' || button === 'product.buyNow') void this.buy(button);
  }

  protected toggleWishlist(): void {
    void this.wishlist.toggle(this.product().id, this.path());
  }

  private chosenOptions(): { name: string; value: string }[] {
    return this.product().attributes.flatMap((attribute) => {
      const value = attribute.values.find((v) => v.id === this.selection()[attribute.id]);
      if (!value) return [];
      return [
        {
          name: this.i18n.pick(attribute.name_en, attribute.name_bn),
          value: this.i18n.pick(value.label_en, value.label_bn),
        },
      ];
    });
  }
}
