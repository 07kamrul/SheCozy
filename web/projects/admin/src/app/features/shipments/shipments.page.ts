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

import { TakaPipe } from '@shecozy/core/format';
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
  imports: [RouterLink, DatePipe, TakaPipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold tracking-tight text-ink">Shipments</h1>
      <div class="flex flex-wrap items-center gap-2.5">
        <input
          class="input w-full sm:w-56"
          type="search"
          placeholder="Order code or consignment"
          aria-label="Search shipments"
          [value]="q()"
          (change)="q.set($any($event.target).value)"
        />
        <select
          class="input w-full sm:w-44"
          aria-label="Remittance"
          (change)="remitted.set($any($event.target).value)"
        >
          <option value="">All</option>
          <option value="false">COD not remitted</option>
          <option value="true">Remitted</option>
        </select>
        @if (canWrite()) {
          <button
            type="button"
            class="btn-outline py-2"
            [class.bg-brand-50]="showRemit()"
            (click)="showRemit.set(!showRemit())"
          >
            Record remittance
          </button>
        }
      </div>
    </div>

    @if (showRemit()) {
      <section class="card mb-5 space-y-3 border-brand-200 p-5">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-bold text-ink">COD remittance from courier</h2>
            <p class="mt-0.5 text-xs text-muted">
              One per line: <code class="rounded bg-surface-low px-1.5 py-0.5">consignment_id, amount, reference</code>
            </p>
          </div>
          <button
            type="button"
            class="text-xs font-semibold text-muted hover:text-ink"
            (click)="showRemit.set(false)"
          >
            Close
          </button>
        </div>
        <textarea
          class="input min-h-28 font-mono text-xs"
          placeholder="1400137, 970, STDF-DEC-30"
          [value]="remitText()"
          (input)="remitText.set($any($event.target).value)"
        ></textarea>
        <div class="flex justify-end">
          <button type="button" class="btn-primary" [disabled]="busy()" (click)="remit()">
            Save remittance
          </button>
        </div>
      </section>
    }

    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
        <table class="table-cards w-full">
          <thead>
            <tr>
              <th class="th-sc">Order</th>
              <th class="th-sc">Courier</th>
              <th class="th-sc">Consignment</th>
              <th class="th-sc text-right">COD</th>
              <th class="th-sc">Booked</th>
              <th class="th-sc">Remitted</th>
              <th class="th-sc">Status</th>
              <th class="th-sc text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            @if (shipments.isLoading() && !shipments.hasValue()) {
              @for (i of [1, 2, 3, 4, 5]; track i) {
                <tr>
                  <td class="td-sc" colspan="8"><div class="skeleton h-6"></div></td>
                </tr>
              }
            }
            @for (s of shipments.value()?.items ?? []; track s.id) {
              <tr class="transition hover:bg-surface-low/65">
                <td class="td-sc">
                  <a
                    [routerLink]="['/orders', s.order_code]"
                    class="font-bold text-brand-500 hover:underline"
                  >
                    {{ s.order_code }}
                  </a>
                </td>
                <td class="td-sc font-medium capitalize" data-label="Courier">{{ s.courier }}</td>
                <td class="td-sc font-mono text-xs text-muted" data-label="Consignment">{{ s.consignment_id ?? '—' }}</td>
                <td class="td-sc text-right font-semibold tabular-nums" data-label="COD">
                  {{ s.cod_amount | taka }}
                </td>
                <td class="td-sc text-muted" data-label="Booked">{{ s.created_at | date: 'd MMM' }}</td>
                <td class="td-sc text-muted" data-label="Remitted">
                  {{ s.remitted_at ? (s.remitted_at | date: 'd MMM') : '—' }}
                </td>
                <td class="td-sc" data-label="Status"><sca-status [value]="s.status" /></td>
                <td class="td-sc text-right" data-label="Action">
                  @if (canWrite() && s.status !== 'cancelled' && s.status !== 'delivered') {
                    <button
                      type="button"
                      class="text-xs font-semibold text-error hover:underline"
                      [disabled]="busy()"
                      (click)="cancel(s)"
                    >
                      Cancel
                    </button>
                  } @else {
                    <span class="text-muted">—</span>
                  }
                </td>
              </tr>
            } @empty {
              @if (!shipments.isLoading()) {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="8">No shipments.</td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (shipments.error()) {
      <p class="field-error mt-3">
        Could not load shipments.
        <button type="button" class="underline" (click)="shipments.reload()">Retry</button>
      </p>
    }
    @if (shipments.hasValue()) {
      <sc-pagination
        class="mt-5 block"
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
