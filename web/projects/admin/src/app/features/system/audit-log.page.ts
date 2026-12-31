import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';

import { PaginationComponent } from '@shecozy/shared/pagination';
import { PAGE_SIZE } from '../../core/admin.services';
import { AuditApi } from '../../core/engagement.services';
import { AuditLogEntry } from '../../core/engagement.types';
import {
  AuditFilters,
  DiffRow,
  EMPTY_AUDIT_FILTERS,
  auditDiff,
  toAuditQuery,
  withinDateRange,
} from './audit-log.logic';

type TextFilter = Exclude<keyof AuditFilters, 'date_from' | 'date_to'>;

@Component({
  selector: 'sca-audit-log-page',
  imports: [DatePipe, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5">
      <h1 class="text-2xl font-bold tracking-tight text-ink">Audit log</h1>
      <p class="mt-0.5 text-sm text-muted">
        Immutable trail of staff actions, stock adjustments, and order status updates.
      </p>
    </div>

    <form
      class="card mb-5 grid gap-3.5 p-5 sm:grid-cols-3 lg:grid-cols-6"
      (submit)="$event.preventDefault(); apply()"
    >
      @for (f of textFilters; track f.key) {
        <label class="block">
          <span class="label">{{ f.label }}</span>
          <input
            class="input"
            [placeholder]="f.placeholder"
            [value]="draft()[f.key]"
            (input)="patch(f.key, $any($event.target).value)"
          />
        </label>
      }
      <label class="block">
        <span class="label">From</span>
        <input
          class="input"
          type="date"
          [value]="draft().date_from"
          (input)="patch('date_from', $any($event.target).value)"
        />
      </label>
      <label class="block">
        <span class="label">To</span>
        <input
          class="input"
          type="date"
          [value]="draft().date_to"
          (input)="patch('date_to', $any($event.target).value)"
        />
      </label>
      <div class="flex items-end gap-2 sm:col-span-3 lg:col-span-6">
        <button type="submit" class="btn-primary py-2">Apply filters</button>
        <button type="button" class="btn-outline py-2 text-ink" (click)="clear()">Clear</button>
      </div>
    </form>

    <div class="card divide-y divide-line/60 overflow-hidden">
      @for (e of entries(); track e.id) {
        <div class="transition hover:bg-surface-low/50">
          <button
            type="button"
            class="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 text-left text-sm"
            [attr.aria-expanded]="openId() === e.id"
            (click)="toggle(e.id)"
          >
            <span class="w-36 shrink-0 text-xs tabular-nums text-muted">
              {{ e.created_at | date: 'd MMM y, HH:mm' }}
            </span>
            <span class="font-mono text-xs font-bold text-ink">{{ e.action }}</span>
            <span class="font-mono text-xs font-semibold text-brand-500">
              {{ e.entity_type }}#{{ e.entity_id ?? '—' }}
            </span>
            <span class="ml-auto text-xs font-medium text-muted">
              {{ e.actor_id ? 'Staff #' + e.actor_id : 'System' }}
            </span>
          </button>
          @if (openId() === e.id) {
            <div class="border-t border-line/50 bg-surface-low/50 px-5 py-3.5">
              @if (e.note) {
                <p class="mb-2.5 text-xs text-ink"><b>Note:</b> {{ e.note }}</p>
              }
              <div class="overflow-x-auto rounded-lg border border-line/60 bg-white">
                <table class="w-full table-fixed text-xs">
                  <thead class="bg-surface-low text-left text-muted">
                    <tr>
                      <th class="w-40 px-3 py-2 font-semibold">Field</th>
                      <th class="px-3 py-2 font-semibold">Before</th>
                      <th class="px-3 py-2 font-semibold">After</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-line/40 font-mono">
                    @for (row of diff(e); track row.key) {
                      <tr [class.bg-warning-soft/35]="row.changed">
                        <td class="px-3 py-2 align-top font-sans font-semibold text-ink">
                          {{ row.key }}
                        </td>
                        <td class="break-all px-3 py-2 align-top" [class.text-error]="row.changed">
                          {{ row.before }}
                        </td>
                        <td class="break-all px-3 py-2 align-top" [class.text-success]="row.changed">
                          {{ row.after }}
                        </td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="3" class="px-3 py-3 font-sans text-muted">
                          No field snapshot recorded.
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          }
        </div>
      } @empty {
        <p class="py-12 text-center text-sm text-muted">
          {{ logs.isLoading() ? 'Loading…' : 'No audit entries match these filters.' }}
        </p>
      }
    </div>

    @if (logs.error()) {
      <p class="field-error mt-3">
        Could not load the audit log.
        <button type="button" class="underline" (click)="logs.reload()">Retry</button>
      </p>
    }
    @if (logs.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="page()"
        [total]="logs.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class AuditLogPage {
  private readonly api = inject(AuditApi);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly textFilters: readonly { key: TextFilter; label: string; placeholder: string }[] = [
    { key: 'actor_id', label: 'Staff ID', placeholder: 'e.g. 3' },
    { key: 'entity_type', label: 'Entity', placeholder: 'e.g. order' },
    { key: 'entity_id', label: 'Entity ID', placeholder: 'e.g. SC100137' },
    { key: 'action', label: 'Action', placeholder: 'e.g. order_status' },
  ];
  protected readonly draft = signal<AuditFilters>(EMPTY_AUDIT_FILTERS);
  protected readonly filters = signal<AuditFilters>(EMPTY_AUDIT_FILTERS);
  protected readonly page = linkedSignal(() => (this.filters(), 1));
  protected readonly openId = signal<number | null>(null);
  protected readonly logs = rxResource({
    params: () => toAuditQuery(this.filters(), this.page()),
    stream: ({ params }) => this.api.list(params),
  });
  /** Date range is also applied here in case the API ignores date_from/date_to. */
  protected readonly entries = computed(() => {
    const { date_from, date_to } = this.filters();
    return (this.logs.value()?.items ?? []).filter((e) =>
      withinDateRange(e.created_at, date_from, date_to),
    );
  });

  protected patch(key: keyof AuditFilters, value: string): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected apply(): void {
    this.filters.set(this.draft());
  }

  protected clear(): void {
    this.draft.set(EMPTY_AUDIT_FILTERS);
    this.filters.set(EMPTY_AUDIT_FILTERS);
  }

  protected toggle(id: number): void {
    this.openId.update((current) => (current === id ? null : id));
  }

  protected diff(e: AuditLogEntry): DiffRow[] {
    return auditDiff(e.before, e.after);
  }
}
