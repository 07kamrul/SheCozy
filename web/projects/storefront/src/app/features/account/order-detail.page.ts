import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  inject,
  input,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { Order, OrderItem } from '../../core/api.types';
import { CartStore } from '../../core/cart.store';
import { focusAfterRender } from '../../core/focus';
import { NamedPipe, OrderStatusPipe, statusLook } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { LocalDatePipe } from '../../core/local-date';
import { PaymentMethodPipe } from '../../core/payment-methods';
import { Seo } from '../../core/seo';
import { CatalogService, OrderService, ReturnRequestInput } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { IconComponent } from '../../shared/icon';
import { OrderItemsComponent } from '../../shared/order-items';
import { OrderTimelineComponent } from '../../shared/order-timeline';
import { OrderTotalsComponent } from '../../shared/order-totals';
import { ORDER_TEXT, PAYMENT_STATUS } from '../../shared/order.text';
import { ErrorStateComponent } from '../../shared/state-views';
import { ORDER_DETAIL_TEXT } from './order-detail.text';
import { canCancel, canRequestReturn } from './order-rules';
import { RETURN_REASONS } from './returns.text';

type OpenPanel = 'cancel' | 'return' | 'review';
type Panel = OpenPanel | 'none';

@Component({
  selector: 'sc-order-detail-page',
  imports: [
    ErrorStateComponent,
    IconComponent,
    LocalDatePipe,
    NamedPipe,
    OrderItemsComponent,
    OrderStatusPipe,
    OrderTimelineComponent,
    OrderTotalsComponent,
    PaymentMethodPipe,
    RouterLink,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-detail.page.html',
})
export class OrderDetailPage {
  private readonly orders = inject(OrderService);
  private readonly catalog = inject(CatalogService);
  private readonly toasts = inject(Toasts);
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly orderTitle = viewChild<ElementRef<HTMLElement>>('orderTitle');
  private readonly formTitle = viewChild<ElementRef<HTMLElement>>('formTitle');
  private readonly cancelButton = viewChild<ElementRef<HTMLElement>>('cancelButton');
  private readonly returnButton = viewChild<ElementRef<HTMLElement>>('returnButton');
  private readonly reviewButtons = viewChildren<ElementRef<HTMLElement>>('reviewButton');
  protected readonly cart = inject(CartStore);
  protected readonly i18n = inject(I18nStore);
  protected readonly text = ORDER_DETAIL_TEXT;
  protected readonly orderText = ORDER_TEXT;
  protected readonly paymentStatus = PAYMENT_STATUS;
  protected readonly reasons = RETURN_REASONS;
  protected readonly reasonValues = Object.keys(RETURN_REASONS);
  protected readonly statusLook = statusLook;

  readonly code = input.required<string>();

  protected readonly order = rxResource({
    params: () => this.code(),
    stream: ({ params }) => this.orders.myOrder(params),
  });
  protected readonly o = computed<Order | null>(() =>
    this.order.hasValue() ? this.order.value() : null,
  );
  protected readonly errorText = computed(() => errorMessage(this.order.error()));
  protected readonly cancellable = computed(() => this.o() !== null && canCancel(this.o()!.status));
  protected readonly returnable = computed(
    () => this.o() !== null && canRequestReturn(this.o()!, new Date()),
  );
  protected readonly reviewable = computed(() => this.o()?.status === 'delivered');

  protected readonly panel = signal<Panel>('none');
  protected readonly busy = signal(false);
  protected readonly cancelReason = signal('');

  protected readonly returnType = signal<ReturnRequestInput['type']>('exchange');
  protected readonly returnReason = signal<ReturnRequestInput['reason']>('wrong_size');
  protected readonly returnNote = signal('');
  protected readonly returnQty = signal<Readonly<Record<number, number>>>({});

  protected readonly reviewItem = signal<OrderItem | null>(null);
  protected readonly rating = signal(5);
  protected readonly reviewBody = signal('');

  constructor() {
    inject(Seo).set(ORDER_TEXT.details);
  }

  protected nameOf(item: OrderItem): string {
    return this.i18n.pick(item.product_name, item.product_name_bn);
  }

  protected setReturnQty(itemId: number, raw: string, max: number): void {
    const qty = Math.max(0, Math.min(max, Number(raw) || 0));
    this.returnQty.update((q) => ({ ...q, [itemId]: qty }));
  }

  protected open(panel: OpenPanel): void {
    this.panel.set(panel);
    this.goTo(this.formTitle);
  }

  protected openReview(item: OrderItem): void {
    this.reviewItem.set(item);
    this.rating.set(5);
    this.reviewBody.set('');
    this.open('review');
  }

  /** Hides a form and gives the focus back to the button that opened it. */
  protected close(panel: OpenPanel): void {
    this.panel.set('none');
    focusAfterRender(() => this.openerOf(panel), this.injector);
  }

  private openerOf(panel: OpenPanel): ElementRef<HTMLElement> | undefined {
    if (panel === 'cancel') return this.cancelButton();
    if (panel === 'return') return this.returnButton();
    const index = this.o()?.items.findIndex((item) => item.id === this.reviewItem()?.id) ?? -1;
    return this.reviewButtons()[index];
  }

  /** Hides a form that was sent. Its button may be gone by now, so the focus goes to the order. */
  private finish(): void {
    this.panel.set('none');
    this.goTo(this.orderTitle);
  }

  /** Both titles are at the top of the page. On a phone that is far from the buttons that lead there. */
  private goTo(title: () => ElementRef<HTMLElement> | undefined): void {
    if (this.destroyRef.destroyed) return; // scrolling would move the page the shopper is on now
    focusAfterRender(title, this.injector, { preventScroll: true });
    this.view?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Puts the same items in the bag. One that is sold out gets a message of its own from the cart. */
  protected async reorder(): Promise<void> {
    for (const item of this.o()?.items ?? []) await this.cart.add(item.variant_id, item.qty);
  }

  protected async cancel(): Promise<void> {
    const reason = this.cancelReason().trim();
    if (reason.length < 3) {
      this.toasts.error(ORDER_DETAIL_TEXT.needsReason);
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.orders.cancel(this.code(), reason));
      this.toasts.success(ORDER_DETAIL_TEXT.cancelled);
      this.finish();
      this.order.reload();
    });
  }

  protected async submitReturn(): Promise<void> {
    const lines = Object.entries(this.returnQty())
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ order_item_id: Number(id), qty }));
    if (lines.length === 0) {
      this.toasts.error(ORDER_DETAIL_TEXT.needsItem);
      return;
    }
    await this.run(async () => {
      const res = await firstValueFrom(
        this.orders.requestReturn(this.code(), {
          type: this.returnType(),
          reason: this.returnReason(),
          description: this.returnNote().trim() || null,
          lines,
        }),
      );
      this.toasts.success(this.i18n.t(ORDER_DETAIL_TEXT.returnSent, { code: res.code }));
      this.finish();
      this.returnQty.set({});
    });
  }

  protected async submitReview(): Promise<void> {
    const item = this.reviewItem();
    if (!item) return;
    await this.run(async () => {
      await firstValueFrom(
        this.catalog.createReview(item.product_slug, {
          rating: this.rating(),
          body: this.reviewBody().trim() || null,
          order_item_id: item.id,
        }),
      );
      this.toasts.success(ORDER_DETAIL_TEXT.reviewSent);
      this.finish();
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
