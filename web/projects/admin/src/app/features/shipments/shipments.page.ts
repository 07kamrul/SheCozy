import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { Toasts } from '@shecozy/core/toasts';
import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { PAGE_SIZE, ShippingApi } from '../../core/admin.services';
import { AdminShipmentRow } from '../../core/admin.types';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

interface RemitLine {
  consignment_id: string;
  amount: number;
  reference: string | null;
}

/** Parses "consignment_id,amount[,reference]" lines pasted from a courier statement. */
export function parseRemittance(text: string): { lines: RemitLine[]; errors: number[] } {
  const lines: RemitLine[] = [];
  const errors: number[] = [];
  text.split('\n').forEach((raw, i) => {
    const row = raw.trim();
    if (!row) return;
    const [id, amount, ref] = row.split(',').map((s) => s.trim());
    const value = Number(amount);
    if (!id || !amount || !Number.isFinite(value) || value < 0) errors.push(i + 1);
    else lines.push({ consignment_id: id, amount: value, reference: ref || null });
  });
  return { lines, errors };
}

@Component({
  selector: 'sca-shipments-page',
  imports: [RouterLink, DatePipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Shipments</h1>
      <div class="flex flex-wrap gap-2">
        <input
          class="input w-56"
          type="search"
          placeholder="Order code or consignment"
          aria-label="Search shipments"
          [value]="q()"
          (change)="q.set($any($event.target).value)"
        />
        <select
          class="input w-40"
          aria-label="Remittance"
          (change)="remitted.set($any($event.target).value)"
        >
          <option value="">All</option>
          <option value="false">COD not remitted</option>
          <option value="true">Remitted</option>
        </select>
        @if (canWrite()) {
          <button class="btn-outline" (click)="showRemit.set(!showRemit())">
            Record remittance
          </button>
        }
      </div>
    </div>

    @if (showRemit()) {
      <section class="card mb-4 space-y-2 p-4">
        <h2 class="font-bold">COD remittance from courier</h2>
        <p class="text-xs text-muted">
          One per line: <code>consignment_id, amount, reference</code>
        </p>
        <textarea
          class="input min-h-28 font-mono text-xs"
          [value]="remitText()"
          (input)="remitText.set($any($event.target).value)"
        ></textarea>
        <button class="btn-primary" [disabled]="busy()" (click)="remit()">Save remittance</button>
      </section>
    }

    <div class="card overflow-x-auto">
      <table class="w-full">
        <thead>
          <tr>
            <th class="th-sc">Order</th>
            <th class="th-sc">Courier</th>
            <th class="th-sc">Consignment</th>
            <th class="th-sc text-right">COD</th>
            <th class="th-sc">Booked</th>
            <th class="th-sc">Remitted</th>
            <th class="th-sc">Status</th>
            <th class="th-sc"></th>
          </tr>
        </thead>
        <tbody>
          @for (s of shipments.value()?.items ?? []; track s.id) {
            <tr>
              <td class="td-sc">
                <a
                  [routerLink]="['/orders', s.order_code]"
                  class="font-semibold text-brand-600 hover:underline"
                  >{{ s.order_code }}</a
                >
              </td>
              <td class="td-sc capitalize">{{ s.courier }}</td>
              <td class="td-sc font-mono text-xs">{{ s.consignment_id ?? '—' }}</td>
              <td class="td-sc text-right">৳{{ s.cod_amount }}</td>
              <td class="td-sc">{{ s.created_at | date: 'd MMM' }}</td>
              <td class="td-sc">{{ s.remitted_at ? (s.remitted_at | date: 'd MMM') : '—' }}</td>
              <td class="td-sc"><sca-status [value]="s.status" /></td>
              <td class="td-sc text-right">
                @if (canWrite() && s.status !== 'cancelled' && s.status !== 'delivered') {
                  <button
                    class="text-red-600 hover:underline"
                    [disabled]="busy()"
                    (click)="cancel(s)"
                  >
                    Cancel
                  </button>
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td class="td-sc py-8 text-center text-muted" colspan="8">
                {{ shipments.isLoading() ? 'Loading…' : 'No shipments.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (shipments.error()) {
      <p class="field-error mt-2">
        Could not load shipments.
        <button class="underline" (click)="shipments.reload()">Retry</button>
      </p>
    }
    @if (shipments.hasValue()) {
      <sc-pagination
        class="mt-4 block"
        [page]="page()"
        [total]="shipments.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class ShipmentsPage {
  private readonly api = inject(ShippingApi);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  protected readonly pageSize = PAGE_SIZE;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('shipping.write'));
  protected readonly q = signal('');
  protected readonly remitted = signal('');
  protected readonly page = linkedSignal(() => (this.q(), this.remitted(), 1));
  protected readonly showRemit = signal(false);
  protected readonly remitText = signal('');

  protected readonly shipments = rxResource({
    params: () => ({ q: this.q() || null, remitted: this.remitted() || null, page: this.page() }),
    stream: ({ params }) => this.api.list(params),
  });

  protected async cancel(s: AdminShipmentRow): Promise<void> {
    if (!confirm(`Cancel shipment for ${s.order_code}?`)) return;
    if (await this.runner.run(() => firstValueFrom(this.api.cancel(s.id)), 'Shipment cancelled'))
      this.shipments.reload();
  }

  protected async remit(): Promise<void> {
    const { lines, errors } = parseRemittance(this.remitText());
    if (errors.length) {
      this.toasts.error(`Check line(s) ${errors.join(', ')}.`);
      return;
    }
    if (!lines.length) {
      this.toasts.error('Paste at least one line.');
      return;
    }
    if (
      await this.runner.run(
        () => firstValueFrom(this.api.remit(lines)),
        `${lines.length} remittance line(s) saved`,
      )
    ) {
      this.remitText.set('');
      this.showRemit.set(false);
      this.shipments.reload();
    }
  }
}
