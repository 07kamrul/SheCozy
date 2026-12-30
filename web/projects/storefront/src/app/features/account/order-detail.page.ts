import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { Order, OrderItem } from '../../core/api.types';
import { OrderStatusPipe, TakaPipe } from '../../core/format';
import { Seo } from '../../core/seo';
import { CatalogService, OrderService, ReturnRequestInput } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { IconComponent } from '../../shared/icon';
import { OrderDetailsComponent } from '../../shared/order-details';
import { ErrorStateComponent } from '../../shared/state-views';
import { canCancel, canRequestReturn } from './order-rules';

type Panel = 'none' | 'cancel' | 'return' | 'review';

@Component({
  selector: 'sc-order-detail-page',
  imports: [
    IconComponent,
    RouterLink,
    DatePipe,
    TakaPipe,
    OrderStatusPipe,
    OrderDetailsComponent,
    ErrorStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-detail.page.html',
})
export class OrderDetailPage {
  private readonly orders = inject(OrderService);
  private readonly catalog = inject(CatalogService);
  private readonly toasts = inject(Toasts);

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
    inject(Seo).set('Order details');
  }

  protected setReturnQty(itemId: number, raw: string, max: number): void {
    const qty = Math.max(0, Math.min(max, Number(raw) || 0));
    this.returnQty.update((q) => ({ ...q, [itemId]: qty }));
  }

  protected openReview(item: OrderItem): void {
    this.reviewItem.set(item);
    this.rating.set(5);
    this.reviewBody.set('');
    this.panel.set('review');
  }

  protected async cancel(): Promise<void> {
    const reason = this.cancelReason().trim();
    if (reason.length < 3) {
      this.toasts.error('Please tell us why you are cancelling.');
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.orders.cancel(this.code(), reason));
      this.toasts.success('Your order has been cancelled.');
      this.panel.set('none');
      this.order.reload();
    });
  }

  protected async submitReturn(): Promise<void> {
    const lines = Object.entries(this.returnQty())
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ order_item_id: Number(id), qty }));
    if (lines.length === 0) {
      this.toasts.error('Choose at least one item and quantity.');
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
      this.toasts.success(`Request ${res.code} submitted. We'll contact you shortly.`);
      this.panel.set('none');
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
      this.toasts.success('Thanks! Your review will appear after moderation.');
      this.panel.set('none');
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
