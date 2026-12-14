import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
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
import { InventoryApi, PAGE_SIZE } from '../../core/admin.services';
import { AdjustmentType, StockRow } from '../../core/admin.types';
import { actionRunner } from '../../shared/ui';

const ADJUSTMENT_TYPES: readonly AdjustmentType[] = [
  'adjustment',
  'damage',
  'count_correction',
  'return_restock',
];

@Component({
  selector: 'sca-inventory-page',
  imports: [RouterLink, DatePipe, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Inventory</h1>
      <div class="flex flex-wrap items-center gap-2">
        <input
          class="input w-56"
          type="search"
          placeholder="Search SKU or product"
          aria-label="Search stock"
          [value]="q()"
          (change)="q.set($any($event.target).value)"
        />
        <label class="flex items-center gap-2 text-sm"
          ><input
            type="checkbox"
            class="accent-brand-500"
            [checked]="lowOnly()"
            (change)="lowOnly.set($any($event.target).checked)"
          />
          Low stock only</label
        >
      </div>
    </div>

    <div class="card overflow-x-auto">
      <table class="w-full">
        <thead>
          <tr>
            <th class="th-sc">Product</th>
            <th class="th-sc">SKU</th>
            <th class="th-sc text-right">On hand</th>
            <th class="th-sc text-right">Reserved</th>
            <th class="th-sc text-right">Available</th>
            <th class="th-sc">Reorder at / qty</th>
            <th class="th-sc">Bin</th>
            <th class="th-sc"></th>
          </tr>
        </thead>
        <tbody>
          @for (r of rows.value()?.items ?? []; track r.variant_id) {
            <tr [class.bg-red-50]="r.is_low">
              <td class="td-sc">
                <a
                  [routerLink]="['/products', r.product_id]"
                  class="font-semibold hover:text-brand-600"
                  >{{ r.product_name }}</a
                >
                <div class="text-xs text-muted">{{ r.label }}</div>
              </td>
              <td class="td-sc font-mono text-xs">{{ r.sku }}</td>
              <td class="td-sc text-right">{{ r.on_hand }}</td>
              <td class="td-sc text-right">{{ r.reserved }}</td>
              <td class="td-sc text-right font-semibold" [class.text-red-600]="r.is_low">
                {{ r.available }}
              </td>
              <td class="td-sc">{{ r.reorder_point }} / {{ r.reorder_qty }}</td>
              <td class="td-sc">{{ r.bin_location ?? '—' }}</td>
              <td class="td-sc whitespace-nowrap text-right">
                <button
                  class="font-semibold text-brand-600 hover:underline"
                  (click)="openHistory(r)"
                >
                  History
                </button>
                @if (canWrite()) {
                  ·
                  <button
                    class="font-semibold text-brand-600 hover:underline"
                    (click)="openAdjust(r)"
                  >
                    Adjust
                  </button>
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td class="td-sc py-8 text-center text-muted" colspan="8">
                {{ rows.isLoading() ? 'Loading…' : 'Nothing to show.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (rows.error()) {
      <p class="field-error mt-2">
        Could not load stock. <button class="underline" (click)="rows.reload()">Retry</button>
      </p>
    }
    @if (rows.hasValue()) {
      <sc-pagination
        class="mt-4 block"
        [page]="page()"
        [total]="rows.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }

    @if (active(); as r) {
      <div class="fixed inset-0 z-40 flex justify-end bg-black/30" (click)="close()">
        <aside
          class="h-full w-full max-w-md overflow-y-auto bg-white p-5"
          (click)="$event.stopPropagation()"
          role="dialog"
          aria-modal="true"
        >
          <div class="mb-4 flex items-start justify-between">
            <div>
              <h2 class="font-bold">{{ r.product_name }}</h2>
              <p class="text-sm text-muted">{{ r.label }} · {{ r.sku }}</p>
            </div>
            <button aria-label="Close" (click)="close()">✕</button>
          </div>

          @if (mode() === 'adjust') {
            <form class="space-y-3" (submit)="$event.preventDefault(); adjust(r)">
              <label class="block"
                ><span class="label">Change (+ adds, − removes) *</span>
                <input
                  class="input"
                  type="number"
                  step="1"
                  [value]="delta()"
                  (input)="delta.set($any($event.target).value)"
              /></label>
              <label class="block"
                ><span class="label">Type</span>
                <select class="input" (change)="adjType.set($any($event.target).value)">
                  @for (t of adjustmentTypes; track t) {
                    <option [value]="t" [selected]="t === adjType()">
                      {{ t.replaceAll('_', ' ') }}
                    </option>
                  }
                </select></label
              >
              <label class="block"
                ><span class="label">Reason *</span
                ><input
                  class="input"
                  maxlength="300"
                  [value]="reason()"
                  (input)="reason.set($any($event.target).value)"
              /></label>
              <button class="btn-primary w-full" [disabled]="busy()">Apply adjustment</button>
            </form>
            <hr class="my-5 border-line" />
            <form class="space-y-3" (submit)="$event.preventDefault(); saveLevel(r)">
              <h3 class="font-semibold">Reorder settings</h3>
              <div class="grid grid-cols-2 gap-3">
                <label class="block"
                  ><span class="label">Reorder point</span
                  ><input
                    class="input"
                    type="number"
                    min="0"
                    [value]="reorderPoint()"
                    (input)="reorderPoint.set($any($event.target).value)"
                /></label>
                <label class="block"
                  ><span class="label">Reorder qty</span
                  ><input
                    class="input"
                    type="number"
                    min="0"
                    [value]="reorderQty()"
                    (input)="reorderQty.set($any($event.target).value)"
                /></label>
              </div>
              <label class="block"
                ><span class="label">Bin location</span
                ><input
                  class="input"
                  maxlength="50"
                  [value]="bin()"
                  (input)="bin.set($any($event.target).value)"
              /></label>
              <button class="btn-outline w-full" [disabled]="busy()">Save settings</button>
            </form>
          } @else {
            <ul class="divide-y divide-line text-sm">
              @for (m of movements.value()?.items ?? []; track m.id) {
                <li class="flex justify-between py-2">
                  <div>
                    <span class="capitalize">{{ m.type.replaceAll('_', ' ') }}</span>
                    @if (m.ref_id) {
                      <span class="text-muted"> · {{ m.ref_type }} {{ m.ref_id }}</span>
                    }
                    @if (m.reason) {
                      <div class="text-xs text-muted">{{ m.reason }}</div>
                    }
                    <div class="text-xs text-muted">
                      {{ m.created_at | date: 'd MMM y, h:mm a' }}
                    </div>
                  </div>
                  <b [class.text-green-700]="m.qty_delta > 0" [class.text-red-600]="m.qty_delta < 0"
                    >{{ m.qty_delta > 0 ? '+' : '' }}{{ m.qty_delta }}</b
                  >
                </li>
              } @empty {
                <li class="py-4 text-center text-muted">
                  {{ movements.isLoading() ? 'Loading…' : 'No movements yet.' }}
                </li>
              }
            </ul>
          }
        </aside>
      </div>
    }
  `,
})
export class InventoryPage {
  private readonly api = inject(InventoryApi);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  /** Query param from dashboard alerts. */
  readonly low_stock = input<string | undefined>();

  protected readonly pageSize = PAGE_SIZE;
  protected readonly adjustmentTypes = ADJUSTMENT_TYPES;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('inventory.write'));
  protected readonly q = signal('');
  protected readonly lowOnly = linkedSignal(
    () => this.low_stock() === 'true' || this.low_stock() === '1',
  );
  protected readonly page = linkedSignal(() => (this.q(), this.lowOnly(), 1));

  protected readonly rows = rxResource({
    params: () => ({ q: this.q() || null, low_stock: this.lowOnly() || null, page: this.page() }),
    stream: ({ params }) => this.api.list(params),
  });

  protected readonly active = signal<StockRow | null>(null);
  protected readonly mode = signal<'adjust' | 'history'>('adjust');
  protected readonly delta = signal('');
  protected readonly adjType = signal<AdjustmentType>('adjustment');
  protected readonly reason = signal('');
  protected readonly reorderPoint = signal('');
  protected readonly reorderQty = signal('');
  protected readonly bin = signal('');

  protected readonly movements = rxResource({
    params: () => (this.mode() === 'history' ? this.active()?.variant_id : undefined),
    stream: ({ params }) => this.api.movements({ variant_id: params }),
  });

  protected openAdjust(r: StockRow): void {
    this.delta.set('');
    this.reason.set('');
    this.adjType.set('adjustment');
    this.reorderPoint.set(String(r.reorder_point));
    this.reorderQty.set(String(r.reorder_qty));
    this.bin.set(r.bin_location ?? '');
    this.mode.set('adjust');
    this.active.set(r);
  }

  protected openHistory(r: StockRow): void {
    this.mode.set('history');
    this.active.set(r);
  }

  protected close(): void {
    this.active.set(null);
  }

  protected async adjust(r: StockRow): Promise<void> {
    const delta = Math.trunc(Number(this.delta()));
    const reason = this.reason().trim();
    if (!delta || !reason) {
      this.toasts.error('Enter a non-zero change and a reason.');
      return;
    }
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.adjust(r.variant_id, delta, this.adjType(), reason)),
      'Stock adjusted',
    );
    if (ok) {
      this.close();
      this.rows.reload();
    }
  }

  protected async saveLevel(r: StockRow): Promise<void> {
    const point = Math.max(0, Math.trunc(Number(this.reorderPoint()) || 0));
    const qty = Math.max(0, Math.trunc(Number(this.reorderQty()) || 0));
    const ok = await this.runner.run(
      () =>
        firstValueFrom(
          this.api.updateLevel(r.variant_id, {
            reorder_point: point,
            reorder_qty: qty,
            bin_location: this.bin().trim() || null,
          }),
        ),
      'Settings saved',
    );
    if (ok) this.rows.reload();
  }
}
