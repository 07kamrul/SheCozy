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

import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { AfterSalesApi, PAGE_SIZE } from '../../core/admin.services';
import { ReturnDecision, ReturnRequest } from '../../core/admin.types';
import { IconComponent } from '../../shared/icon';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

type RefundMethod = 'bkash' | 'sslcommerz' | 'cash';

/** Allowed next decisions per return status (mirrors backend returns workflow). */
export const RETURN_NEXT: Readonly<Record<string, readonly ReturnDecision[]>> = {
  requested: ['approved', 'rejected'],
  approved: ['received', 'rejected'],
  received: ['refunded', 'rejected'],
  refunded: ['completed'],
};

const REFUND_METHODS: readonly { value: RefundMethod; label: string }[] = [
  { value: 'bkash', label: 'bKash' },
  { value: 'sslcommerz', label: 'SSLCommerz' },
  { value: 'cash', label: 'Cash' },
];

const TABS = ['', 'requested', 'approved', 'received', 'refunded', 'completed', 'rejected'];

@Component({
  selector: 'sca-returns-page',
  imports: [RouterLink, DatePipe, PaginationComponent, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'active.set(null)',
  },
  template: `
    <h1 class="mb-4 text-2xl font-bold tracking-tight text-ink">Returns &amp; exchanges</h1>

    <!-- Stitch Filter Pill Strip -->
    <div class="mb-4 flex flex-wrap gap-2">
      @for (t of tabs; track t) {
        <button
          type="button"
          class="rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition"
          [class]="
            tab() === t
              ? 'bg-sidebar text-white shadow-xs'
              : 'border border-line bg-white text-ink hover:border-brand-300 hover:bg-brand-50'
          "
          [attr.aria-pressed]="tab() === t"
          (click)="tab.set(t)"
        >
          {{ t || 'All' }}
        </button>
      }
    </div>

    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full">
          <thead>
            <tr>
              <th class="th-sc">Return</th>
              <th class="th-sc">Order</th>
              <th class="th-sc">Type</th>
              <th class="th-sc">Reason</th>
              <th class="th-sc text-center">Items</th>
              <th class="th-sc">Requested</th>
              <th class="th-sc">Status</th>
              <th class="th-sc text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            @if (returns.isLoading() && !returns.hasValue()) {
              @for (i of [1, 2, 3, 4]; track i) {
                <tr>
                  <td class="td-sc" colspan="8"><div class="skeleton h-7"></div></td>
                </tr>
              }
            }
            @for (r of returns.value()?.items ?? []; track r.code) {
              <tr class="transition hover:bg-surface-low/65">
                <td class="td-sc font-mono text-xs font-semibold text-ink">{{ r.code }}</td>
                <td class="td-sc">
                  <a
                    [routerLink]="['/orders', r.order_code]"
                    class="font-bold text-brand-500 hover:underline"
                  >
                    {{ r.order_code }}
                  </a>
                </td>
                <td class="td-sc capitalize text-ink">{{ r.type }}</td>
                <td class="td-sc">
                  <p class="font-semibold text-ink">{{ r.reason.replaceAll('_', ' ') }}</p>
                  @if (r.description) {
                    <p class="mt-0.5 max-w-xs truncate text-xs text-muted" [title]="r.description">
                      {{ r.description }}
                    </p>
                  }
                </td>
                <td class="td-sc text-center tabular-nums">{{ itemCount(r) }}</td>
                <td class="td-sc text-muted">{{ r.created_at | date: 'd MMM y' }}</td>
                <td class="td-sc"><sca-status [value]="r.status" /></td>
                <td class="td-sc text-right">
                  @if (canWrite() && next(r).length) {
                    <button
                      type="button"
                      class="text-xs font-bold text-brand-500 hover:underline"
                      (click)="open(r)"
                    >
                      Decide
                    </button>
                  } @else {
                    <span class="text-muted">—</span>
                  }
                </td>
              </tr>
            } @empty {
              @if (!returns.isLoading()) {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="8">No return requests.</td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (returns.error()) {
      <p class="field-error mt-3">
        Could not load returns.
        <button type="button" class="underline" (click)="returns.reload()">Retry</button>
      </p>
    }
    @if (returns.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="page()"
        [total]="returns.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }

    @if (active(); as r) {
      <div
        class="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
        (click)="active.set(null)"
      >
        <div
          class="card w-full max-w-md space-y-4 rounded-2xl p-6 shadow-xl"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="'Decide return ' + r.code"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-center justify-between">
            <h2 class="text-base font-bold text-ink">{{ r.code }} · {{ r.order_code }}</h2>
            <button
              type="button"
              class="rounded-md p-1 text-muted hover:bg-surface-low hover:text-ink"
              aria-label="Close dialog"
              (click)="active.set(null)"
            >
              <sca-icon name="close" [size]="18" />
            </button>
          </div>
          <label class="block">
            <span class="label">Decision</span>
            <select class="input" (change)="decision.set($any($event.target).value)">
              @for (d of next(r); track d) {
                <option [value]="d" [selected]="d === decision()" class="capitalize">
                  {{ d }}
                </option>
              }
            </select>
          </label>
          @if (decision() === 'refunded') {
            <label class="block">
              <span class="label">Refund method</span>
              <select class="input" (change)="refundMethod.set($any($event.target).value)">
                @for (m of refundMethods; track m.value) {
                  <option [value]="m.value" [selected]="m.value === refundMethod()">
                    {{ m.label }}
                  </option>
                }
              </select>
            </label>
          }
          <label class="block">
            <span class="label">Note {{ decision() === 'rejected' ? '*' : '' }}</span>
            <textarea
              class="input min-h-20"
              maxlength="500"
              placeholder="Staff decision note…"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
            ></textarea>
          </label>
          <div class="flex justify-end gap-2 pt-1">
            <button type="button" class="btn-outline" (click)="active.set(null)">Cancel</button>
            <button
              type="button"
              class="btn-primary"
              [disabled]="busy() || (decision() === 'rejected' && !note().trim())"
              (click)="decide(r)"
            >
              Confirm
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ReturnsPage {
  private readonly api = inject(AfterSalesApi);
  private readonly auth = inject(AdminAuth);
  private readonly runner = actionRunner();

  readonly status = input<string | undefined>();
  protected readonly tabs = TABS;
  protected readonly refundMethods = REFUND_METHODS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('returns.write'));
  protected readonly tab = linkedSignal(() => this.status() ?? '');
  protected readonly page = linkedSignal(() => (this.tab(), 1));
  protected readonly returns = rxResource({
    params: () => ({ status: this.tab() || null, page: this.page() }),
    stream: ({ params }) => this.api.returns(params),
  });

  protected readonly active = signal<ReturnRequest | null>(null);
  protected readonly decision = signal<ReturnDecision>('approved');
  protected readonly refundMethod = signal<RefundMethod>('bkash');
  protected readonly note = signal('');

  protected next(r: ReturnRequest): readonly ReturnDecision[] {
    return RETURN_NEXT[r.status] ?? [];
  }

  protected itemCount(r: ReturnRequest): number {
    return r.items.reduce((sum, i) => sum + i.qty, 0);
  }

  protected open(r: ReturnRequest): void {
    this.decision.set(this.next(r)[0]);
    this.refundMethod.set('bkash');
    this.note.set('');
    this.active.set(r);
  }

  protected async decide(r: ReturnRequest): Promise<void> {
    const ok = await this.runner.run(
      () =>
        firstValueFrom(
          this.api.decide(r.code, this.decision(), this.note().trim() || null, this.refundMethod()),
        ),
      'Return updated',
    );
    if (ok) {
      this.active.set(null);
      this.returns.reload();
    }
  }
}
