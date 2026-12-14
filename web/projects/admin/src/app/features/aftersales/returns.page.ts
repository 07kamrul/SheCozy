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
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

type RefundMethod = 'bkash' | 'sslcommerz' | 'cash';

/** Allowed next decisions per return status (mirrors backend returns workflow). */
export const RETURN_NEXT: Readonly<Record<string, readonly ReturnDecision[]>> = {
  requested: ['approved', 'rejected'],
  approved: ['received', 'rejected'],
  received: ['refunded', 'completed'],
  refunded: ['completed'],
};

const TABS = ['', 'requested', 'approved', 'received', 'refunded', 'completed', 'rejected'];

@Component({
  selector: 'sca-returns-page',
  imports: [RouterLink, DatePipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-4 text-xl font-bold">Returns &amp; exchanges</h1>
    <div class="mb-3 flex flex-wrap gap-1">
      @for (t of tabs; track t) {
        <button
          class="rounded-full px-3 py-1 text-sm capitalize"
          [class]="tab() === t ? 'bg-ink text-white' : 'bg-white border border-line'"
          (click)="tab.set(t)"
        >
          {{ t || 'All' }}
        </button>
      }
    </div>
    <div class="card overflow-x-auto">
      <table class="w-full">
        <thead>
          <tr>
            <th class="th-sc">Return</th>
            <th class="th-sc">Order</th>
            <th class="th-sc">Type</th>
            <th class="th-sc">Reason</th>
            <th class="th-sc">Items</th>
            <th class="th-sc">Requested</th>
            <th class="th-sc">Status</th>
            <th class="th-sc"></th>
          </tr>
        </thead>
        <tbody>
          @for (r of returns.value()?.items ?? []; track r.code) {
            <tr>
              <td class="td-sc font-mono text-xs">{{ r.code }}</td>
              <td class="td-sc">
                <a
                  [routerLink]="['/orders', r.order_code]"
                  class="font-semibold text-brand-600 hover:underline"
                  >{{ r.order_code }}</a
                >
              </td>
              <td class="td-sc capitalize">{{ r.type }}</td>
              <td class="td-sc">
                {{ r.reason.replaceAll('_', ' ') }}
                @if (r.description) {
                  <div class="max-w-xs truncate text-xs text-muted" [title]="r.description">
                    {{ r.description }}
                  </div>
                }
              </td>
              <td class="td-sc">{{ itemCount(r) }}</td>
              <td class="td-sc">{{ r.created_at | date: 'd MMM y' }}</td>
              <td class="td-sc"><sca-status [value]="r.status" /></td>
              <td class="td-sc text-right">
                @if (canWrite() && next(r).length) {
                  <button class="font-semibold text-brand-600 hover:underline" (click)="open(r)">
                    Decide
                  </button>
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td class="td-sc py-8 text-center text-muted" colspan="8">
                {{ returns.isLoading() ? 'Loading…' : 'No return requests.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (returns.error()) {
      <p class="field-error mt-2">
        Could not load returns. <button class="underline" (click)="returns.reload()">Retry</button>
      </p>
    }
    @if (returns.hasValue()) {
      <sc-pagination
        class="mt-4 block"
        [page]="page()"
        [total]="returns.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }

    @if (active(); as r) {
      <div
        class="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4"
        (click)="active.set(null)"
      >
        <div
          class="card w-full max-w-md space-y-3 p-5"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          <h2 class="font-bold">{{ r.code }} · {{ r.order_code }}</h2>
          <label class="block"
            ><span class="label">Decision</span>
            <select class="input" (change)="decision.set($any($event.target).value)">
              @for (d of next(r); track d) {
                <option [value]="d" [selected]="d === decision()" class="capitalize">
                  {{ d }}
                </option>
              }
            </select></label
          >
          @if (decision() === 'refunded') {
            <label class="block"
              ><span class="label">Refund method</span>
              <select class="input" (change)="refundMethod.set($any($event.target).value)">
                <option value="bkash">bKash</option>
                <option value="sslcommerz">SSLCommerz</option>
                <option value="cash">Cash</option>
              </select></label
            >
          }
          <label class="block"
            ><span class="label">Note {{ decision() === 'rejected' ? '*' : '' }}</span>
            <textarea
              class="input min-h-16"
              maxlength="500"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
            ></textarea>
          </label>
          <div class="flex justify-end gap-2">
            <button class="btn-outline" (click)="active.set(null)">Cancel</button>
            <button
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
