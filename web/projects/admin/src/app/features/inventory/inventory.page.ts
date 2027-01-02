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
import { IconComponent } from '../../shared/icon';
import { actionRunner } from '../../shared/ui';

const ADJUSTMENT_TYPES: readonly AdjustmentType[] = [
  'adjustment',
  'damage',
  'count_correction',
  'return_restock',
];

@Component({
  selector: 'sca-inventory-page',
  imports: [RouterLink, DatePipe, PaginationComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
  },
  template: `
    <div class="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-400">Stock &amp; Bins</p>
        <h1 class="admin-display mt-0.5 text-3xl">Inventory</h1>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <input
          class="input w-full rounded-full sm:w-64"
          type="search"
          placeholder="Search SKU or product"
          aria-label="Search stock"
          [value]="q()"
          (change)="q.set($any($event.target).value)"
        />
        <label class="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink sm:text-sm">
          <input
            type="checkbox"
            class="h-4 w-4 rounded border-line accent-brand-500"
            [checked]="lowOnly()"
            (change)="lowOnly.set($any($event.target).checked)"
          />
          <span>Low stock only</span>
        </label>
      </div>
    </div>

    <!-- Stitch KPI Summary Strip -->
    @if (rows.hasValue()) {
      <div class="mb-5 grid gap-4 sm:grid-cols-3">
        <div class="card flex items-center justify-between p-4">
          <div>
            <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">Tracked SKUs</p>
            <p class="mt-1 text-2xl font-bold tabular-nums text-ink">
              {{ rows.value().meta.total }}
            </p>
          </div>
          <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-low text-brand-500">
            <sca-icon name="inventory" [size]="20" />
          </span>
        </div>
        <div class="card flex items-center justify-between p-4">
          <div>
            <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Low stock (page)
            </p>
            <p
              class="mt-1 text-2xl font-bold tabular-nums"
              [class]="lowOnPage() > 0 ? 'text-error' : 'text-ink'"
            >
              {{ lowOnPage() }}
            </p>
          </div>
          <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-error-soft/60 text-error">
            <sca-icon name="alert" [size]="20" />
          </span>
        </div>
        <div class="card flex items-center justify-between p-4">
          <div>
            <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Reserved units (page)
            </p>
            <p class="mt-1 text-2xl font-bold tabular-nums text-ink">{{ reservedOnPage() }}</p>
          </div>
          <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100/70 text-brand-500">
            <sca-icon name="orders" [size]="20" />
          </span>
        </div>
      </div>
    }

    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
        <table class="table-cards w-full">
          <thead>
            <tr>
              <th class="th-sc">Product</th>
              <th class="th-sc">SKU</th>
              <th class="th-sc text-right">On hand</th>
              <th class="th-sc text-right">Reserved</th>
              <th class="th-sc text-right">Available</th>
              <th class="th-sc">Reorder at / qty</th>
              <th class="th-sc">Bin</th>
              <th class="th-sc text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            @if (rows.isLoading() && !rows.hasValue()) {
              @for (i of [1, 2, 3, 4, 5]; track i) {
                <tr>
                  <td class="td-sc" colspan="8"><div class="skeleton h-7"></div></td>
                </tr>
              }
            }
            @for (r of rows.value()?.items ?? []; track r.variant_id) {
              <tr
                class="transition hover:bg-surface-low/65"
                [class.bg-error-soft/25]="r.is_low"
              >
                <td class="td-sc">
                  <a
                    [routerLink]="['/products', r.product_id]"
                    class="font-bold text-ink hover:text-brand-500 hover:underline"
                  >
                    {{ r.product_name }}
                  </a>
                  <p class="mt-0.5 text-xs text-muted">{{ r.label }}</p>
                </td>
                <td class="td-sc font-mono text-xs text-ink" data-label="SKU">{{ r.sku }}</td>
                <td class="td-sc text-right tabular-nums" data-label="On hand">{{ r.on_hand }}</td>
                <td class="td-sc text-right tabular-nums text-muted" data-label="Reserved">{{ r.reserved }}</td>
                <td
                  data-label="Available"
                  class="td-sc text-right font-bold tabular-nums"
                  [class.text-error]="r.is_low"
                >
                  {{ r.available }}
                </td>
                <td class="td-sc tabular-nums text-muted" data-label="Reorder at / qty">{{ r.reorder_point }} / {{ r.reorder_qty }}</td>
                <td class="td-sc font-mono text-xs text-muted" data-label="Bin">{{ r.bin_location ?? '—' }}</td>
                <td class="td-sc whitespace-nowrap text-right" data-label="Actions">
                  <!-- Side by side in the phone card too. -->
                  <span class="max-md:inline-flex max-md:gap-6">
                    <button
                      type="button"
                      class="text-xs font-semibold text-muted hover:text-brand-500 hover:underline"
                      (click)="openHistory(r)"
                    >
                      History
                    </button>
                    @if (canWrite()) {
                      <span class="mx-1.5 text-line max-md:hidden">·</span>
                      <button
                        type="button"
                        class="text-xs font-bold text-brand-500 hover:underline"
                        (click)="openAdjust(r)"
                      >
                        Adjust
                      </button>
                    }
                  </span>
                </td>
              </tr>
            } @empty {
              @if (!rows.isLoading()) {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="8">Nothing to show.</td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (rows.error()) {
      <p class="field-error mt-3">
        Could not load stock.
        <button type="button" class="underline" (click)="rows.reload()">Retry</button>
      </p>
    }
    @if (rows.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="page()"
        [total]="rows.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }

    @if (active(); as r) {
      <div
        class="fixed inset-0 z-40 flex justify-end bg-plum/45 backdrop-blur-[2px]"
        (click)="close()"
      >
        <aside
          class="flex h-full w-full max-w-md flex-col rounded-l-3xl border-l border-line/60 bg-white shadow-2xl"
          (click)="$event.stopPropagation()"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="r.product_name"
        >
          <header class="flex items-start justify-between border-b border-line/70 px-5 py-4">
            <div>
              <h2 class="text-base font-bold text-ink">{{ r.product_name }}</h2>
              <p class="mt-0.5 font-mono text-xs text-muted">{{ r.label }} · {{ r.sku }}</p>
            </div>
            <button
              type="button"
              class="rounded-md p-1 text-muted hover:bg-surface-low hover:text-ink"
              aria-label="Close"
              (click)="close()"
            >
              <sca-icon name="close" [size]="18" />
            </button>
          </header>

          <div class="flex-1 overflow-y-auto p-5">
            @if (mode() === 'adjust') {
              <form class="space-y-3.5" (submit)="$event.preventDefault(); adjust(r)">
                <label class="block">
                  <span class="label">Change (+ adds, − removes) *</span>
                  <input
                    class="input"
                    type="number"
                    step="1"
                    [value]="delta()"
                    (input)="delta.set($any($event.target).value)"
                  />
                </label>
                <label class="block">
                  <span class="label">Type</span>
                  <select class="input" (change)="adjType.set($any($event.target).value)">
                    @for (t of adjustmentTypes; track t) {
                      <option [value]="t" [selected]="t === adjType()">
                        {{ t.replaceAll('_', ' ') }}
                      </option>
                    }
                  </select>
                </label>
                <label class="block">
                  <span class="label">Reason *</span>
                  <input
                    class="input"
                    maxlength="300"
                    placeholder="e.g. Restocked from Dhaka warehouse"
                    [value]="reason()"
                    (input)="reason.set($any($event.target).value)"
                  />
                </label>
                <button type="submit" class="btn-primary w-full" [disabled]="busy()">
                  Apply adjustment
                </button>
              </form>

              <hr class="my-6 border-line/70" />

              <form class="space-y-3.5" (submit)="$event.preventDefault(); saveLevel(r)">
                <h3 class="text-sm font-bold text-ink">Reorder settings</h3>
                <div class="grid grid-cols-2 gap-3">
                  <label class="block">
                    <span class="label">Reorder point</span>
                    <input
                      class="input"
                      type="number"
                      min="0"
                      [value]="reorderPoint()"
                      (input)="reorderPoint.set($any($event.target).value)"
                    />
                  </label>
                  <label class="block">
                    <span class="label">Reorder qty</span>
                    <input
                      class="input"
                      type="number"
                      min="0"
                      [value]="reorderQty()"
                      (input)="reorderQty.set($any($event.target).value)"
                    />
                  </label>
                </div>
                <label class="block">
                  <span class="label">Bin location</span>
                  <input
                    class="input"
                    maxlength="50"
                    placeholder="e.g. A5-14"
                    [value]="bin()"
                    (input)="bin.set($any($event.target).value)"
                  />
                </label>
                <button type="submit" class="btn-outline w-full" [disabled]="busy()">
                  Save settings
                </button>
              </form>
            } @else {
              <ul class="divide-y divide-line/60 text-sm">
                @for (m of movements.value()?.items ?? []; track m.id) {
                  <li class="flex items-start justify-between gap-3 py-3">
                    <div>
                      <span class="font-semibold capitalize text-ink">
                        {{ m.type.replaceAll('_', ' ') }}
                      </span>
                      @if (m.ref_id) {
                        <span class="text-xs text-muted"> · {{ m.ref_type }} {{ m.ref_id }}</span>
                      }
                      @if (m.reason) {
                        <p class="mt-0.5 text-xs text-muted">{{ m.reason }}</p>
                      }
                      <p class="mt-1 text-[11px] text-muted">
                        {{ m.created_at | date: 'd MMM y, h:mm a' }}
                      </p>
                    </div>
                    <span
                      class="badge tabular-nums"
                      [class]="
                        m.qty_delta > 0
                          ? 'bg-success-soft text-[#166534]'
                          : 'bg-error-soft text-[#93000a]'
                      "
                    >
                      {{ m.qty_delta > 0 ? '+' : '' }}{{ m.qty_delta }}
                    </span>
                  </li>
                } @empty {
                  <li class="py-8 text-center text-xs text-muted">
                    {{ movements.isLoading() ? 'Loading…' : 'No movements yet.' }}
                  </li>
                }
              </ul>
            }
          </div>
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

  protected readonly lowOnPage = computed(
    () => (this.rows.value()?.items ?? []).filter((r) => r.is_low).length,
  );
  protected readonly reservedOnPage = computed(() =>
    (this.rows.value()?.items ?? []).reduce((sum, r) => sum + r.reserved, 0),
  );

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
