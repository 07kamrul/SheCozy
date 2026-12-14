import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '@shecozy/core/api';
import { TakaPipe } from '@shecozy/core/format';
import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { OrderTransition } from '../../core/admin.types';
import { OrdersApi } from '../../core/admin.services';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';
import { ACTION_LABELS, needsNote, nextStatuses, riskTone } from './orders.logic';

@Component({
  selector: 'sca-order-detail-page',
  imports: [RouterLink, DatePipe, TakaPipe, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-detail.page.html',
})
export class OrderDetailPage {
  private readonly api = inject(OrdersApi);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  readonly code = input.required<string>();
  protected readonly order = rxResource({
    params: () => this.code(),
    stream: ({ params }) => this.api.get(params),
  });
  protected readonly history = rxResource({
    params: () => this.code(),
    stream: ({ params }) => this.api.customerHistory(params),
  });
  protected readonly o = computed(() => (this.order.hasValue() ? this.order.value() : null));
  protected readonly errorText = computed(() => errorMessage(this.order.error()));
  protected readonly busy = this.runner.busy;
  protected readonly labels = ACTION_LABELS;
  protected readonly canWrite = computed(() => this.auth.can('orders.write'));
  protected readonly canShip = computed(() => this.auth.can('shipping.write'));
  protected readonly canPay = computed(() => this.auth.can('payments.write'));
  protected readonly actions = computed(() => (this.o() ? nextStatuses(this.o()!.status) : []));

  protected readonly pending = signal<OrderTransition | null>(null);
  protected readonly note = signal('');
  protected readonly adminNote = linkedSignal(() => this.o()?.admin_note ?? '');
  protected readonly courier = signal<'steadfast' | 'manual'>('steadfast');
  protected readonly trackingCode = signal('');
  protected readonly payMethod = signal('bkash');
  protected readonly payAmount = signal('');
  protected readonly payTxn = signal('');

  /** Invoice is staff-only HTML: fetch with the bearer token, then open it as a blob. */
  protected async openInvoice(): Promise<void> {
    const tab = window.open('', '_blank');
    await this.runner.run(async () => {
      const html = await firstValueFrom(
        this.http.get(`/api/v1/admin/orders/${encodeURIComponent(this.code())}/invoice`, {
          responseType: 'text',
        }),
      );
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      if (tab) tab.location.href = url;
      else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
  }

  protected tone(score: number): string {
    return riskTone(score);
  }

  protected historyEntries(): [string, unknown][] {
    return this.history.hasValue()
      ? Object.entries(this.history.value()).filter(([, v]) => typeof v !== 'object')
      : [];
  }

  protected startTransition(to: OrderTransition): void {
    if (needsNote(to)) {
      this.note.set('');
      this.pending.set(to);
      return;
    }
    void this.transition(to, null);
  }

  protected async confirmTransition(): Promise<void> {
    const to = this.pending();
    if (!to) return;
    if (this.note().trim().length < 3) {
      this.toasts.error('Please add a short reason.');
      return;
    }
    await this.transition(to, this.note().trim());
  }

  private async transition(to: OrderTransition, note: string | null): Promise<void> {
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.transition(this.code(), to, note)),
      `Order ${this.labels[to].toLowerCase()}`,
    );
    if (ok) {
      this.pending.set(null);
      this.order.reload();
    }
  }

  protected async saveNote(): Promise<void> {
    const ok = await this.runner.run(
      () =>
        firstValueFrom(
          this.api.update(this.code(), { admin_note: this.adminNote().trim() || null }),
        ),
      'Note saved',
    );
    if (ok) this.order.reload();
  }

  protected async book(): Promise<void> {
    const tracking = this.trackingCode().trim() || null;
    if (this.courier() === 'manual' && !tracking) {
      this.toasts.error('Enter the tracking code for a manual shipment.');
      return;
    }
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.book(this.code(), this.courier(), tracking)),
      'Shipment booked',
    );
    if (ok) {
      this.trackingCode.set('');
      this.order.reload();
    }
  }

  protected async addPayment(): Promise<void> {
    const amount = Number(this.payAmount());
    if (!Number.isFinite(amount) || amount <= 0) {
      this.toasts.error('Enter a valid amount.');
      return;
    }
    const ok = await this.runner.run(
      () =>
        firstValueFrom(
          this.api.addPayment(this.code(), this.payMethod(), amount, this.payTxn().trim() || null),
        ),
      'Payment recorded',
    );
    if (ok) {
      this.payAmount.set('');
      this.payTxn.set('');
      this.order.reload();
    }
  }
}
